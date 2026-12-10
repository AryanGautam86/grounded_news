"""The outlet name shown to readers and used to count distinct coverage."""


def outlet_of(kind: str, source_name: str, author: str | None) -> str:
    if kind == "x":
        return f"{author or source_name} on X"
    if kind == "gnews":
        return author or source_name      # Google News items carry the real publisher
    return source_name
