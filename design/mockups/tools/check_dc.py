"""Static checks for .dc.html artboards: catches the format's silent failures.

Usage: python3 -I check_dc.py FILE...
"""
import re
import sys
from html.parser import HTMLParser

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
EXPR = re.compile(r"[!+*/<>=?()&|]|\s-\s")
EMOJI = re.compile("[\U0001F300-\U0001FAFF☀-➿]")


class Balance(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack, self.errors, self.loops = [], [], []
        self.missing_hint = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "sc-for":
            if "hint-placeholder-count" not in a:
                self.missing_hint.append(f"sc-for line {self.getpos()[0]}")
            if a.get("as"):
                self.loops.append(a["as"])
        if tag == "sc-if" and "hint-placeholder-val" not in a:
            self.missing_hint.append(f"sc-if line {self.getpos()[0]}")
        if tag in VOID:
            return
        self.stack.append((tag, self.getpos()[0]))

    def handle_startendtag(self, tag, attrs):
        if tag not in VOID and tag not in {"path", "circle", "rect", "line", "polyline", "polygon", "ellipse"}:
            self.errors.append(f"self-closed <{tag}/> line {self.getpos()[0]}")

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        if self.stack and self.stack[-1][0] == tag:
            self.stack.pop()
            return
        idx = next((i for i in range(len(self.stack) - 1, -1, -1) if self.stack[i][0] == tag), None)
        if idx is None:
            self.errors.append(f"stray </{tag}> line {self.getpos()[0]}")
        else:
            for t, ln in self.stack[idx + 1:]:
                self.errors.append(f"unclosed <{t}> from line {ln} (closed by </{tag}> line {self.getpos()[0]})")
            del self.stack[idx:]


def check(path):
    src = open(path, encoding="utf-8").read()
    out = []
    m = re.search(r"<x-dc>(.*)</x-dc>", src, re.S)
    sm = re.search(r'<script type="text/x-dc"[^>]*>(.*?)</script>', src, re.S)
    if not m or not sm:
        return [f"missing <x-dc> or logic script"]
    markup, script = m.group(1), sm.group(1)
    if '<script src="./support.js"></script>' not in src:
        out.append("support.js head line missing or altered")
    if "class Component extends DCLogic" not in script:
        out.append("no `class Component extends DCLogic`")
    pre_class = script.split("class Component", 1)[0].strip()
    if pre_class:
        out.append(f"code outside the class: {pre_class[:60]!r}")
    b = Balance()
    b.feed(markup)
    for t, ln in b.stack:
        b.errors.append(f"unclosed <{t}> from line {ln}")
    out += b.errors[:12]
    out += [f"missing hint attr: {x}" for x in b.missing_hint]
    loopvars = set(b.loops) | {"$index"}
    holes = re.findall(r"\{\{\s*(.*?)\s*\}\}", markup)
    bad = sorted({h for h in holes if EXPR.search(h) and h not in ("true", "false")})
    out += [f"expression hole: {{{{ {h} }}}}" for h in bad]
    missing = set()
    for h in holes:
        root = h.split(".")[0]
        if root in loopvars or root in ("true", "false") or re.fullmatch(r"-?\d+(\.\d+)?", root):
            continue
        if not re.search(r"(?<![\w$.])" + re.escape(root) + r"\b\s*[:,}]|\b" + re.escape(root) + r"\s*\n", script):
            missing.add(root)
    out += [f"hole not returned by renderVals? {r}" for r in sorted(missing)]
    if EMOJI.search(src):
        out.append("emoji found: " + ", ".join(sorted(set(EMOJI.findall(src)))[:5]))
    root_div = re.search(r'<div style="([^"]*)"', markup)
    if root_div and not re.search(r"width:\s*(390|820)px", root_div.group(1)):
        out.append("root div is not 390/820 px wide")
    if re.search(r"<(iframe|object|embed)\b", markup):
        out.append("iframe/object/embed used")
    if re.search(r"innerHTML|appendChild|window\.", script):
        out.append("script touches innerHTML/appendChild/window")
    out.append(f"ok-size {len(src)} chars, {len(holes)} holes")
    return out


for p in sys.argv[1:]:
    print(f"== {p.rsplit('/', 1)[-1]}")
    for line in check(p):
        print("  ", line)
