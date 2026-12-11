import ast
import json
import sys
from pathlib import Path


def describe(node, class_name=None):
    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
        prefix = "async def" if isinstance(node, ast.AsyncFunctionDef) else "def"
        signature = f"{prefix} {node.name}({ast.unparse(node.args)})"
        if node.returns is not None:
            signature += f" -> {ast.unparse(node.returns)}"
        kind = "method" if class_name else "function"
        name = f"{class_name}.{node.name}" if class_name else node.name
    else:
        bases = ", ".join(ast.unparse(base) for base in node.bases)
        suffix = f"({bases})" if bases else ""
        signature = f"class {node.name}{suffix}"
        kind = "class"
        name = node.name

    return {
        "kind": kind,
        "name": name,
        "signature": signature,
        "line": node.lineno,
        "documentation": ast.get_docstring(node) or "",
    }

def collect_symbols(node, class_name=None):
    symbols = []
    if isinstance(node, ast.ClassDef):
        symbols.append(describe(node))
        for child in node.body:
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                symbols.append(describe(child, node.name))
            elif isinstance(child, ast.ClassDef):
                symbols.extend(collect_symbols(child))
    elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
        symbols.append(describe(node, class_name))
    return symbols


def main():
    source_path = Path(sys.argv[1])
    source = source_path.read_text(encoding="utf-8-sig")
    tree = ast.parse(source, filename=str(source_path))
    symbols = []
    for node in tree.body:
        symbols.extend(collect_symbols(node))
    print(json.dumps(symbols, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (OSError, SyntaxError) as error:
        print(f"doc-gen Python parse error: {error}", file=sys.stderr)
        sys.exit(1)
