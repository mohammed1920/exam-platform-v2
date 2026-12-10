import argparse
import datetime
import json
import os
import random
import tempfile
import time

from google import genai
from groq import Groq

GEMINI_KEY = os.getenv("GEMINI_API_KEY")
GROQ_KEY = os.getenv("GROQ_API_KEY")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")

BOOKS_FILE = "books.json"
DATA_DIR = "data"
STATE_FILE = os.path.join("reports", "scan_state.json")
REPORT_FILE = os.path.join("reports", "spelling_report.json")
BATCH_SIZE = max(1, int(os.getenv("SPELLCHECK_BATCH_SIZE", "5")))


def _is_retryable_error(exc):
    """Return whether a provider failure is likely to recover on retry."""
    message = str(exc).lower()
    permanent_markers = (
        "unauthorized", "invalid api key", "permission denied",
        "model not found", "not found", "bad request", "400",
        "401", "403", "404",
    )
    if any(marker in message for marker in permanent_markers):
        return False
    transient_markers = (
        "429", "503", "502", "500", "504", "unavailable",
        "resource_exhausted", "rate limit", "timeout", "timed out",
        "temporarily", "connection", "overloaded", "internal", "استجابة فارغة",
        "jsondecodeerror", "unterminated string", "json صالحاً",
        "json صالح", "invalid json", "incomplete json", "truncated",
        "استجابة الذكاء الاصطناعي غير مطابقة", "عناصر غير صالحة",
    )
    return any(marker in message for marker in transient_markers)


def _retry_provider(provider_name, operation, validator=None, attempts=3):
    """Retry both provider failures and malformed model output safely."""
    last_error = None
    for attempt in range(attempts):
        try:
            content = operation()
            if not isinstance(content, str) or not content.strip():
                raise RuntimeError("استجابة فارغة من الخدمة")
            # Validate inside the retry boundary. Invalid JSON must trigger a retry
            # and then provider fallback, not fail after the fallback decision.
            return validator(content) if validator else content
        except Exception as exc:
            last_error = exc
            if not _is_retryable_error(exc):
                print(f"⚠️ خطأ غير قابل لإعادة المحاولة من {provider_name}: {exc}", flush=True)
                break

        if attempt + 1 < attempts:
            delay = min(2 ** (attempt + 1), 12) + random.uniform(0, 0.75)
            print(
                f"⏳ {provider_name}: المحاولة {attempt + 1} لم تنجح؛ "
                f"إعادة المحاولة بعد {delay:.1f} ثانية.",
                flush=True,
            )
            time.sleep(delay)

    raise RuntimeError(f"{provider_name}: {last_error}") from last_error


def analyze_with_ai(prompt):
    """Try providers sequentially; retry transient and empty responses safely."""
    failures = []

    if GEMINI_KEY:
        try:
            def call_gemini():
                client = genai.Client(
                    api_key=GEMINI_KEY,
                    http_options={"timeout": 45000},
                )
                response = client.models.generate_content(
                    model=GEMINI_MODEL,
                    contents=prompt,
                    config={
                        "response_mime_type": "application/json",
                        "temperature": 0.1,
                        "max_output_tokens": 8192,
                    },
                )
                return response.text if response else None

            result = _retry_provider(
                f"Gemini ({GEMINI_MODEL})", call_gemini,
                validator=parse_ai_response,
            )
            print(f"✅ تمت الاستجابة من Gemini ({GEMINI_MODEL}).", flush=True)
            return result
        except Exception as exc:
            failures.append(str(exc))
            print(f"⚠️ تعذر استخدام Gemini بعد المحاولات المتاحة: {exc}. سيتم التحويل إلى Groq.", flush=True)
    else:
        failures.append("GEMINI_API_KEY غير مضبوط")

    if GROQ_KEY:
        try:
            def call_groq():
                client = Groq(api_key=GROQ_KEY, timeout=45.0, max_retries=0)
                completion = client.chat.completions.create(
                    model=GROQ_MODEL,
                    messages=[{"role": "user", "content": prompt}],
                    response_format={"type": "json_object"},
                    max_completion_tokens=8192,
                    temperature=0.1,
                )
                if not completion.choices:
                    return None
                return completion.choices[0].message.content

            result = _retry_provider(
                f"Groq ({GROQ_MODEL})", call_groq,
                validator=parse_ai_response,
            )
            print(f"✅ تمت الاستجابة من Groq ({GROQ_MODEL}).", flush=True)
            return result
        except Exception as exc:
            failures.append(str(exc))
            print(f"❌ تعذر استخدام Groq بعد المحاولات المتاحة: {exc}", flush=True)
    else:
        failures.append("GROQ_API_KEY غير مضبوط")

    raise RuntimeError("فشل الاتصال بجميع خدمات الذكاء الاصطناعي: " + " | ".join(failures))


def load_json(filepath, default):
    if os.path.exists(filepath):
        try:
            with open(filepath, "r", encoding="utf-8") as file:
                return json.load(file)
        except (OSError, json.JSONDecodeError) as exc:
            raise RuntimeError(f"تعذر قراءة الملف {filepath}: {exc}") from exc
    return default


def save_json(filepath, data):
    directory = os.path.dirname(filepath) or "."
    os.makedirs(directory, exist_ok=True)
    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=directory,
            prefix=".tmp-",
            suffix=".json",
            delete=False,
        ) as file:
            temp_path = file.name
            json.dump(data, file, ensure_ascii=False, indent=2)
            file.write("\n")
        os.replace(temp_path, filepath)
    except Exception:
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)
        raise


def extract_questions_from_file(filepath):
    raw_data = load_json(filepath, None)
    if raw_data is None:
        return []
    if isinstance(raw_data, list):
        return [item for item in raw_data if isinstance(item, dict)]
    if isinstance(raw_data, dict):
        questions = raw_data.get("questions", [])
        if isinstance(questions, list):
            return [item for item in questions if isinstance(item, dict)]
    return []


def get_all_chapters():
    chapters_list = []
    if os.path.exists(DATA_DIR):
        for root, dirs, files in os.walk(DATA_DIR):
            dirs.sort()
            for filename in sorted(files):
                if filename.startswith("chapter_") and filename.endswith(".json"):
                    folder_name = os.path.basename(root)
                    if folder_name != DATA_DIR:
                        chapter_text = filename.replace("chapter_", "").replace(".json", "")
                        chapters_list.append({
                            "book_id": folder_name,
                            "chapter_file": filename,
                            "chapter_num": int(chapter_text) if chapter_text.isdigit() else chapter_text,
                            "full_path": os.path.join(root, filename),
                        })
    return chapters_list


def parse_ai_response(raw_result):
    cleaned = raw_result.strip()
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()

    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"استجابة الذكاء الاصطناعي ليست JSON صالحاً: {exc}") from exc

    if isinstance(parsed, dict):
        parsed = parsed.get("items")
    if not isinstance(parsed, list):
        raise RuntimeError("استجابة الذكاء الاصطناعي غير مطابقة: المطلوب مصفوفة items بصيغة JSON.")
    if any(not isinstance(item, dict) for item in parsed):
        raise RuntimeError("استجابة الذكاء الاصطناعي تحتوي عناصر غير صالحة داخل المصفوفة.")
    return parsed


def run_checker():
    all_chapters = get_all_chapters()
    if not all_chapters:
        raise RuntimeError("لم يتم العثور على أي فصول أو أسئلة داخل مجلد data.")

    state = load_json(STATE_FILE, {"chapter_index": 0, "start_batch": 0})
    if not isinstance(state, dict):
        raise RuntimeError("ملف حالة الفحص غير صالح؛ لم يتم تغيير المؤشر.")

    ch_index = state.get("chapter_index", 0)
    start_batch = state.get("start_batch", 0)
    if (
        not isinstance(ch_index, int) or isinstance(ch_index, bool) or ch_index < 0
        or not isinstance(start_batch, int) or isinstance(start_batch, bool) or start_batch < 0
    ):
        raise RuntimeError("قيم مؤشر الفحص غير صالحة؛ لم يتم تغيير الحالة.")

    if ch_index >= len(all_chapters):
        print("🔄 اكتملت دورة الفحص؛ ستبدأ دورة جديدة من الفصل الأول.")
        ch_index = 0
        start_batch = 0

    current_ch = all_chapters[ch_index]
    print(
        f"📖 جاري فحص: {current_ch['book_id']} / {current_ch['chapter_file']} "
        f"(الفصل {ch_index + 1} من {len(all_chapters)})",
        flush=True,
    )

    questions = extract_questions_from_file(current_ch["full_path"])
    if not questions:
        state["chapter_index"] = ch_index + 1
        state["start_batch"] = 0
        save_json(STATE_FILE, state)
        print("⚠️ لا توجد قائمة أسئلة في هذا الملف؛ تم تخطيه.")
        return

    total_q = len(questions)
    if start_batch >= total_q:
        state["chapter_index"] = ch_index + 1
        state["start_batch"] = 0
        save_json(STATE_FILE, state)
        print("✅ اكتمل هذا الفصل؛ سيتم الانتقال للفصل التالي في التشغيل القادم.")
        return

    batch_size = BATCH_SIZE
    end_batch = min(start_batch + batch_size, total_q)
    batch_questions = questions[start_batch:end_batch]

    texts_to_check = []
    for question in batch_questions:
        question_id = question.get("id", "?")
        question_uid = question.get("uid") or question_id
        question_text = question.get("question") or question.get("q", "")
        options = question.get("options") or question.get("opts", [])
        if not isinstance(options, list):
            options = []

        if question_text:
            texts_to_check.append({
                "question_id": question_id,
                "question_uid": question_uid,
                "field": "question",
                "text": question_text,
            })

        for index, option in enumerate(options):
            if option:
                texts_to_check.append({
                    "question_id": question_id,
                    "question_uid": question_uid,
                    "field": f"option_{index}",
                    "text": option,
                })

    prompt = f"""
أنت مدقق لغوي متخصص في مراجعة الأسئلة والخيارات القانونية.
مهمتك: اكتشاف الأخطاء الإملائية الجوهرية فقط، وإصلاح الكلمة الخاطئة بأقل تغيير ممكن.

قواعد إلزامية لصحة التصحيح:
- لا تعِد صياغة السؤال أو الخيار، ولا تلخصه أو تكمله أو تحذف أي جزء منه.
- أبقِ جميع الكلمات والجمل السليمة كما هي حرفياً، وغيّر موضع الخطأ فقط.
- لا تستنتج نصاً مفقوداً من السياق، ولا تخلط نص السؤال بنص خيار آخر.
- يجب أن تكون flagged_word مقطعاً موجوداً حرفياً داخل original.
- إذا لم تكن متأكداً من التصحيح الدقيق أو كان النص ملتبساً، تجاهل الملاحظة ولا تُدرجها.

⚠️ قواعد التجاوز الصارمة (تجاهل هذه الأمور تماماً ولا تعتبرها خطأ):
1. تجاهل همزات القطع والوصل (مثل: الى/إلى، اصلاح/إصلاح، احمد/أحمد، استئناف/إستئناف).
2. تجاهل التفريق بين التاء المربوطة والهاء (مثل: قضية/قضيه).
3. تجاهل الياء والألف المقصورة (مثل: علي/على).

🎯 التركيز فقط على الأخطاء الجوهرية مثل:
- الأحرف المقلوبة أو المفقودة أو الزائدة بداخل الكلمة (مثلاً: "قانونيىة"، "المحمكة"، "عوقبات").
- الكلمات الخاطئة لغوياً أو النحوية الفادحة التي تغير معنى الجملة.
- الكلمات المتداخلة بدون مسافات.

صيغة الرد المطلوبة حصراً ككائن JSON صالح دون أي مقدمات أو شرح:
{{
  "items": [
    {{
      "question_id": 1,
      "question_uid": "معرّف السؤال",
      "field": "question",
      "flagged_word": "الكلمة الخاطئة",
      "corrected_word": "الكلمة الصحيحة فقط"
    }}
  ]
}}

أعد الكلمة المصححة فقط ولا تُعد كتابة السؤال أو الخيار كاملاً؛ سيُجري النظام الاستبدال والتحقق محلياً.
إذا لم تجد أخطاء جوهرية واضحة (غير الهمزات)، أرجع: {{"items": []}}

القائمة للتدقيق:
{json.dumps(texts_to_check, ensure_ascii=False, indent=2)}
"""

    # لا يتم تعديل التقرير أو مؤشر الفحص إلا بعد استلام JSON صالح وتحليله بالكامل.
    parsed_items = []
    if texts_to_check:
        candidates = analyze_with_ai(prompt)
        # Match by stable UID first; numeric IDs alone may collide across datasets.
        source_by_key = {
            (str(entry["question_uid"]), entry["field"]): entry["text"]
            for entry in texts_to_check
        }
        questions_by_uid = {
            str(question.get("uid") or question.get("id", "?")): question
            for question in batch_questions
        }

        # لا نقبل تصحيحاً لا يطابق UID والسؤال والحقل والنص المرسل فعلياً.
        for item in candidates:
            question_id = str(item.get("question_id", ""))
            question_uid = str(item.get("question_uid", ""))
            field = item.get("field")
            source_question = questions_by_uid.get(question_uid)
            expected = source_by_key.get((question_uid, field))
            flagged_word = item.get("flagged_word")
            original = item.get("original", expected)
            corrected = item.get("corrected")

            if source_question is None or expected is None:
                continue
            if str(source_question.get("id", "?")) != question_id:
                continue
            if not isinstance(flagged_word, str) or not flagged_word.strip():
                continue
            if not isinstance(original, str) or original != expected or flagged_word not in original:
                continue

            # Compact contract: only one exact word replacement is accepted.
            # Legacy full-text responses remain supported for compatibility.
            corrected_word = item.get("corrected_word")
            if isinstance(corrected_word, str) and corrected_word.strip():
                if expected.count(flagged_word) != 1:
                    continue
                corrected = expected.replace(flagged_word, corrected_word.strip(), 1)
            if not isinstance(corrected, str) or not corrected.strip() or corrected == original:
                continue
            normalized = {
                "question_id": source_question.get("id", question_id),
                "field": field,
                "flagged_word": flagged_word,
                "original": original,
                "corrected": corrected,
                "book_id": current_ch["book_id"],
                "chapter": current_ch["chapter_num"],
            }
            if source_question.get("uid"):
                normalized["question_uid"] = source_question["uid"]
            parsed_items.append(normalized)

    print("\n--- 📝 نتيجة الفحص ---")
    print(json.dumps(parsed_items, ensure_ascii=False, indent=2))
    print("----------------------\n")

    report = load_json(REPORT_FILE, {"generated_at": "", "items": []})
    if not isinstance(report, dict):
        report = {"generated_at": "", "items": []}
    if not isinstance(report.get("items"), list):
        report["items"] = []

    # منع تكرار الملاحظة نفسها عند إعادة المحاولة بعد تعثر حفظ مؤشر الفحص.
    existing_keys = {
        (str(item.get("question_uid") or item.get("question_id")), item.get("field"), item.get("corrected"))
        for item in report["items"] if isinstance(item, dict)
    }
    for item in parsed_items:
        key = (str(item.get("question_uid") or item.get("question_id")), item.get("field"), item.get("corrected"))
        if key not in existing_keys:
            report["items"].append(item)
            existing_keys.add(key)
    report["generated_at"] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    save_json(REPORT_FILE, report)

    if end_batch >= total_q:
        state["chapter_index"] = ch_index + 1
        state["start_batch"] = 0
    else:
        state["chapter_index"] = ch_index
        state["start_batch"] = end_batch
    save_json(STATE_FILE, state)
    print("💾 تم حفظ التقرير وتحديث مؤشر الفحص بنجاح.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="AI Arabic spelling checker")
    parser.add_argument("--repo-root", default=".", help="مسار جذر المستودع")
    parser.add_argument("--batch-size", type=int, default=BATCH_SIZE, help="عدد الأسئلة في كل تشغيل")
    args = parser.parse_args()
    if args.batch_size < 1:
        parser.error("--batch-size يجب أن يكون رقماً موجباً")
    BATCH_SIZE = args.batch_size
    os.chdir(os.path.abspath(args.repo_root))

    try:
        run_checker()
    except Exception as exc:
        print(f"❌ توقف المدقق الإملائي دون تحديث مؤشر الفحص: {exc}", flush=True)
        raise SystemExit(1)
