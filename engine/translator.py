"""Offline English/Chinese translation. One UTF-8 JSON request per line."""
import sys
sys.dont_write_bytecode = True

import json
import os
import re
from collections import Counter
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).resolve().parent
PACKS = {pair: HERE / f"translate-{pair}-1_9" for pair in ("en_zh", "zh_en")}
LIGATURES = str.maketrans({"ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi",
                            "ﬄ": "ffl", "\u00ad": "", "\u200b": ""})
AUTHOR = r"[A-ZÀ-ÖØ-Þ][\w’'-]+(?: (?:et al\.|and [A-ZÀ-ÖØ-Þ][\w’'-]+|& [A-ZÀ-ÖØ-Þ][\w’'-]+))?"
YEAR = r"(?:19|20)\d\d[a-z]?"
REF = re.compile(
    rf"\({AUTHOR},?\s*{YEAR}(?:;\s*{AUTHOR},?\s*{YEAR})*\)"
    rf"|\b{AUTHOR}\s*\({YEAR}\)"
    r"|\[\s*\d+(?:\s*[,;\-–−]\s*\d+)*\s*\]"
    r"|\((?i:(?:(?:\d+(?:\.\d+)?%\s*)?CI\s*[:,=]|[pnrtz]\s*[=<>≤≥]))[\d\s,.%=<>≤≥±–−\-pnrtzPNRTZ]+\)"
    r"|\$\$[^$\n]+\$\$|\$[^$\n]+\$(?!\d)|\\\(.{1,400}?\\\)|\\\[.{1,400}?\\\]"
    r"|\b(?i:https?://|doi:\s*10\.|10\.\d{4,}/)[^\s<>\[\]()]+(?<![.,;:])"
)
ABBR = re.compile(
    r"(?:\b(?:[A-Za-z]\.){2,}|\b[A-Z]\.|\b(?:et al|e\.g|i\.e|cf|vs|pp?|eqs?|figs?|refs?|vol|no|Dr|Prof|Sect|Sec|Ch|approx|supp|incl|resp)\.)$",
    re.I,
)
END = re.compile(r"""[.?!]+["'”’)]*(?=\s+|$)""")
CJK = r"[\u3400-\u9fff\uf900-\ufaff]"
SUBTITLE = re.compile(
    r"\\(?:fn[^\s}\\]|fs\d|[1-4]?c&?H[\da-f]{3,}|an[1-9]|pos\s*\(|bord\d)"
    r"|\{\s*\\[ibu][01]\s*\}|</?(?:font|i|b|u)(?:\s[^>]*)?>"
    r"|(?:字幕组|字幕翻译|字幕制作|翻译校对|听译校对|听译字幕)",
    re.I,
)
JUNK = re.compile(
    r"请检查\s*url\s*=|中文\s*[（(]简体[）)]|[（(]单位[：:]\s*[千百万亿]*美元[）)]"
    r"|^页[：:]\s*\d+$|(?:https?://|www\.)|>>cmn_Han[st]<<|<unk>", re.I,
)
LOOP = re.compile(r"([\u3400-\u9fffA-Za-z]{1,24})\1{3,}|([\u3400-\u9fffA-Za-z].{4,35})\2{2,}")
# Use the same verified round trip as citations for short mathematical terms
# that the offline model otherwise expands into unrelated dates or prose.
MATH_TERMS = {
    "moore-penrose pseudoinverse": "Moore–Penrose 伪逆",
    "pseudoinverse": "伪逆",
    "cross-entropy": "交叉熵",
    "softmax": "softmax",
    "linear projector": "线性投影算子",
    "null space": "零空间",
    "joint null space": "联合零空间",
    "simplex": "单纯形",
    "simplices": "单纯形",
    "endmember": "端元",
    "endmembers": "端元",
    "spectral unmixing": "光谱解混",
}
MATH_TERM = re.compile(
    r"\b(?:Moore\s*[-–‐‑]\s*Penrose\s+pseudoinverse|pseudoinverse|"
    r"cross[-–‐‑ ]entropy|softmax|linear projector|(?:joint )?null[-‐‑ ]?space|"
    r"simplex|simplices|endmembers?|spectral unmixing)\b", re.I,
)
# "Simplex" also occurs in non-mathematical texts (e.g. radio channels).
# A complete paragraph gives the context that a short formula slot lacks.
GEOMETRY = re.compile(
    r"\b(?:simplices|tetrahedr\w*|convex|barycentric|affine|facets?|vert(?:ex|ices)|"
    r"hulls?|mixtures?|abundances?|unmixing|endmembers?|project(?:ed|ion|ing)?|"
    r"hyperplanes?|volumes?|dimensions?|polytopes?|optimization|topology|geometr\w+|"
    r"edges?|endpoints?|(?:unit|standard|regular|probability) simplex|"
    r"simplex (?:method|algorithm|solver|tableau|constraint|projection|fitting))\b", re.I,
)


class UnreliableTranslation(Exception):
    """The output contains material unrelated to the selected passage."""


def checked_output(source, translated):
    # Reject the entire hypothesis. Removing a subtitle tag alone leaves
    # invented dialogue in the result.
    for pattern in (SUBTITLE, JUNK):
        if pattern.search(translated) and not pattern.search(source):
            raise UnreliableTranslation
    if "原始内容存档于" in translated and not re.search(r"archiv", source, re.I):
        raise UnreliableTranslation
    if re.fullmatch(r"[A-Za-z]+", source):
        # An isolated term may be repeated as a list ("水、水、水和水").
        repeated = re.fullmatch(r"([\u3400-\u9fff]{1,10})(?:[，、,和与 ]+\1){2,}[。.]?", translated)
        if repeated:
            return repeated[1]
    if not translated or len(translated) > max(16, len(source) * 2 + 5):
        raise UnreliableTranslation
    # Ignore punctuation in loops but leave mathematics and citations intact.
    compact = re.sub(r"[\s，、。；：！？,;:!?]+", "", translated)
    if LOOP.search(compact) and not LOOP.search(re.sub(r"\s+", "", source)):
        raise UnreliableTranslation
    return translated


def is_formula(text):
    if text in {"pH", "pKa"} or re.fullmatch(r"[A-Za-z]", text):
        return True
    if not re.search(r"[=<>≈≠≤≥±∑∫∏√^_{}\\+*/×÷α-ωΑ-Ω⁰-⁹₀-₉²³]", text):
        return False
    # Do not send isolated formulas to the language model. Limit plain words
    # to single variables and common mathematical names.
    return all(len(word) <= 2 or word.lower() in {
        "sin", "cos", "tan", "log", "ln", "exp", "lim", "max", "min", "arg",
        "sqrt", "abs", "sum", "frac", "times", "alpha", "beta", "gamma", "delta",
        "sigma", "theta", "pi", "mu", "infty", "cdot", "mathrm", "mathbb",
    } or (word.isupper() and len(word) <= 5) for word in re.findall(r"[A-Za-z]+", text))

# Only replace known mistranslations when the English source contains the term.
# Keep these conservative. General word substitutions often damage other fields.
TERMS = (
    ("deep learning", "深层学习|深入学习", "深度学习"),
    ("deep learning model", "深度学习模式", "深度学习模型"),
    ("training data", "培训数据|培训资料", "训练数据"),
    ("training set", "培训集", "训练集"),
    ("convolutional neural network", "进化神经网络|演化神经网络|复杂神经网络", "卷积神经网络"),
    ("fully connected", "完全连接的神经网络|完全连接神经网络", "全连接神经网络"),
    ("support vector machine", "支持矢量机", "支持向量机"),
    ("transformer architecture", "变压器结构|变压器架构", "Transformer 架构"),
    ("semantic segmentation", "语义分类|语义切分", "语义分割"),
    ("image registration", "图像登记|影像登记|图像注册", "图像配准"),
    ("change detection", "变化探测", "变化检测"),
    ("land cover", "土地覆盖物", "土地覆盖"),
    ("open water", "露天水域", "开阔水域"),
    ("incident light", "事件光", "入射光"),
    ("statistically significant", "在统计学上意义重大|在统计学上是显著的", "具有统计学显著性"),
    ("statistical significance", "统计意义", "统计显著性"),
    ("statistical power", "统计能力", "统计功效"),
    ("sample size", "抽样规模|样本规模", "样本量"),
    ("confidence interval", "置信间隔|信任区间|信心间隔", "置信区间"),
    ("random forest", "随机的森林", "随机森林"),
    ("overfitting", "过度调整|过度拟合", "过拟合"),
    ("standard deviation", "标准偏差", "标准差"),
    ("unit variance", "单位差异", "单位方差"),
    ("zero mean", "零平均值", "零均值"),
    ("gaussian", "高斯语", "高斯分布"),
    ("root mean square", "根平均平方误差|根均方误差", "均方根误差"),
    ("randomized controlled trial", "随机控制的试验|随机控制试验", "随机对照试验"),
    ("systematic review", "系统审查", "系统综述"),
    ("proposed method", "拟议方法|拟议的方法", "所提出的方法"),
    ("proposed model", "拟议模型|拟议的模型", "所提出的模型"),
    ("proposed approach", "拟议办法|拟议的办法|拟议方法|拟议的方法", "所提出的方法"),
)


def sentences(text):
    # Never split at every PDF line wrap. Blank lines are paragraph boundaries.
    start = 0
    for match in END.finditer(text):
        end = match.end()
        if match.group() == ".":
            if ABBR.search(text[max(start, end - 20):end]):
                continue
            # A caption number starts its sentence. In isolation a short
            # string like "Table 1." can elicit unrelated subtitle text.
            if re.fullmatch(r"(?i)\s*(?:table|fig(?:ure)?\.?|eq(?:uation)?\.?|algorithm|appendix)\s*(?:[A-Z]?\d+(?:\.\d+)*|[IVX]+)\.", text[start:end]):
                continue
        piece = text[start:end].strip()
        if piece:
            yield piece
        start = end
    last = text[start:].strip()
    if last:
        yield last


def prepare(text, sp, limit=125):
    """Split before reaching the model's length limit, preferring clauses."""
    tokens = sp.encode(text, out_type=str)
    if len(tokens) <= limit:
        if tokens:
            yield tokens
        return
    while len(tokens) > limit:
        cut = next((i for i in range(limit, limit // 2, -1)
                    if tokens[i-1] in (",", ";", ":", "—", "–")), None)
        if cut is None:
            cut = next((i for i in range(limit, limit // 2, -1)
                        if tokens[i].startswith("▁")), limit)
        yield tokens[:cut]
        tokens = tokens[cut:]
    if tokens:
        yield tokens


def clean_zh(text):
    text = text.strip()
    text = re.sub(r"(?<=" + CJK + r")\s+(?=" + CJK + r")", "", text)
    text = re.sub(r"\s+([，。！？；：、])", r"\1", text)
    text = re.sub(r"([，。！？；：、])\s+(?=" + CJK + r")", r"\1", text)
    text = re.sub(r"(?<=" + CJK + r")\s*([,;:!?])\s*",
                  lambda m: {",": "，", ";": "；", ":": "：", "!": "！", "?": "？"}[m[1]], text)
    text = re.sub(r"(?<=" + CJK + r")\s*\.$", "。", text)
    text = re.sub(r",\s*(?=" + CJK + r")", "，", text)
    return text


def protect(text, math_terms=False, geometry=False):
    """Use recoverable citation markers. A failed round trip discards this attempt."""
    refs = {}
    def marker(match, value=None):
        key = 9181 + len(refs)
        while str(key) in text or f"[{key}]" in refs:
            key += 1
        token = f"[{key}]"
        refs[token] = value or match[0]
        return token
    def term(match):
        name = re.sub(r"\s*[-–‐‑]\s*", "-", match[0].lower())
        name = " ".join(name.split()).replace("cross entropy", "cross-entropy")
        name = re.sub(r"null-?space$", "null space", name)
        if name == "simplex" and (not geometry or re.search(
                r"\b(?:herpes|virus|duplex|radio|channel|transmission|communications?)\b", text, re.I)):
            return match[0]
        return marker(match, MATH_TERMS.get(name))
    safe = REF.sub(marker, text)
    if math_terms:
        safe = MATH_TERM.sub(term, safe)
    return safe, refs


class Translator:
    def __init__(self, pair="en_zh"):
        import ctranslate2
        import sentencepiece
        pack = PACKS[pair]
        self.to_english = pair == "zh_en"
        self.sp = sentencepiece.SentencePieceProcessor(
            model_proto=(pack / "sentencepiece.model").read_bytes())
        self.model = ctranslate2.Translator(
            str(pack / "model"), device="cpu", compute_type="auto",
            inter_threads=1, intra_threads=max(1, min(4, (os.cpu_count() or 4) // 2)))

    @lru_cache(maxsize=192)
    def sentence(self, text, geometry=False):
        safe, refs = protect(text, math_terms=not self.to_english, geometry=geometry)
        if refs and not self.to_english and MATH_TERM.search(text):
            # A lone formula label, sometimes preceded by an article, has
            # no remaining sentence for the model to translate.
            part = re.fullmatch(r"(?:(?:the|an?) )?(\[\d+\])([.,]?)", safe, re.I)
            if part and part[1] in refs:
                return refs[part[1]] + part[2].translate(str.maketrans(".,", "。，"))
            definition = re.fullmatch(r"(?:denote[sd]?|denoting) (?:the )?(\[\d+\])([.,]?)", safe, re.I)
            if definition and definition[1] in refs:
                return "表示" + refs[definition[1]] + definition[2].translate(str.maketrans(".,", "。，"))
        if not re.search(CJK if self.to_english else "[A-Za-z]", safe):
            return text
        if not self.to_english and is_formula(safe):
            return text
        translated = self.infer(safe)
        if refs and any(translated.count(token) != 1 for token in refs):
            translated = self.infer(text)
            refs = {}
        if self.to_english:
            for token, original in refs.items():
                translated = translated.replace(token, original)
            return translated
        if text.endswith(".") and not translated.endswith(("。", "！", "？", "…", "”", "」")):
            translated = translated.rstrip(".") + "。"
        lower = text.lower()
        for term, alternatives, fixed in TERMS:
            if term in lower:
                translated = re.sub(alternatives, fixed, translated)
        if "dropout" in lower and any(t in lower for t in ("neural network", "layer", "overfitting")):
            translated = translated.replace("退学", "Dropout ")
        for token, original in refs.items():
            translated = translated.replace(token, original)
        return translated

    def infer(self, text):
        source = list(prepare(text, self.sp))
        outputs = self.model.translate_batch(
            source, max_batch_size=4, beam_size=4, replace_unknowns=True,
            max_input_length=0, max_decoding_length=240, repetition_penalty=1.05)
        parts = []
        for tokens, output in zip(source, outputs):
            # OPUS uses a different target vocabulary from the source tokenizer.
            words = output.hypotheses[0]
            if not words:
                raise ValueError("Empty output")
            original = "".join(tokens).replace("▁", " ").strip()
            raw = "".join(words).replace("▁", " ").strip()
            if self.to_english:
                raw = re.sub(r"\s+([,.;:!?%)\]])", r"\1", raw)
                raw = re.sub(r"([(\[])\s+", r"\1", raw)
                if (not raw or len(raw) > max(52, len(original) * 10) or
                        LOOP.search(raw) or (JUNK.search(raw) and not JUNK.search(original))):
                    raise UnreliableTranslation
                parts.append(raw)
                continue
            candidate = clean_zh(raw)
            parts.append(checked_output(original, candidate))
        return (" " if self.to_english else "").join(parts)

    def translate(self, text):
        result = []
        for paragraph in re.split(r"\n\s*\n+", text.replace("\r\n", "\n")):
            paragraph = " ".join(paragraph.translate(LIGATURES).split())
            if not paragraph:
                continue
            if self.to_english:
                clauses = re.split(r'(?<=[。！？])\s*', paragraph)
                result.append(" ".join(self.sentence(part) for part in clauses if part))
            else:
                geometry = bool(GEOMETRY.search(paragraph))
                result.append("".join(self.sentence(part, geometry) for part in sentences(paragraph)))
        return "\n\n".join(result)


def numbers(text):
    text = re.sub(r"(?<=\d),(?=\d{3}(?!\d))", "", text.replace("−", "-"))
    return Counter(re.findall(r"(?:(?<![A-Za-z0-9])-)?\d+(?:\.\d+)?", text))


def main():
    sys.stdin.reconfigure(encoding="utf-8-sig")
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    engines = {}
    for line in sys.stdin:
        response = {"id": ""}
        engine = None
        try:
            request = json.loads(line)
            response["id"] = str(request.get("id", ""))
            text = request.get("text", "")
            pair = request.get("source", "en") + "_" + request.get("target", "zh")
            if not isinstance(text, str) or not text.strip():
                response["error"] = "未收到可翻译的文字。"
            elif pair not in PACKS:
                response["error"] = "离线模型仅支持英语和简体中文互译。"
            else:
                if pair not in engines:
                    engines[pair] = Translator(pair)
                engine = engines[pair]
                translated = engine.translate(text)
                if not translated.strip():
                    response["error"] = "未得到译文，请缩小选区后重试。"
                else:
                    response["translation"] = translated
                    if numbers(text) != numbers(translated):
                        response["warning"] = "原文和译文中的数字可能不一致，请核对原文。"
                    elif any(ref[0] not in translated for ref in REF.finditer(text)):
                        response["warning"] = "部分引文或链接的格式可能有变化，请核对原文。"
        except UnreliableTranslation:
            response["error"] = "离线译文可能包含无关内容，请重新选择完整的单词或句子。"
        except Exception as exc:
            response["error"] = ("离线翻译失败，请检查引擎与模型文件。" if engine is None
                                 else "本段离线翻译失败，请缩小选区或重新选择文本。")
            print(type(exc).__name__, file=sys.stderr, flush=True)
        print(json.dumps(response, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
