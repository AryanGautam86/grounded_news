"""The list of sources the ingest worker pulls from (FR-I2..I5).

Topic: AI and technology. Edit this list to change coverage; the worker syncs it
into the `sources` table on every run.
"""

# X accounts, read through X's public embed feed (no API key).
X_ACCOUNTS: list[tuple[str, str]] = [
    # AI labs and companies
    ("OpenAI", "OpenAI"),
    ("AnthropicAI", "Anthropic"),
    ("GoogleDeepMind", "Google DeepMind"),
    ("AIatMeta", "AI at Meta"),
    ("MistralAI", "Mistral AI"),
    ("xai", "xAI"),
    ("huggingface", "Hugging Face"),
    ("nvidia", "NVIDIA"),
    ("Microsoft", "Microsoft"),
    ("perplexity_ai", "Perplexity"),
    # People
    ("sama", "Sam Altman"),
    ("karpathy", "Andrej Karpathy"),
    ("ylecun", "Yann LeCun"),
    ("AndrewYNg", "Andrew Ng"),
    ("demishassabis", "Demis Hassabis"),
    ("DarioAmodei", "Dario Amodei"),
    # Tech press on X
    ("TechCrunch", "TechCrunch"),
    ("verge", "The Verge"),
    ("WIRED", "WIRED"),
    ("arstechnica", "Ars Technica"),
    ("technology", "Bloomberg Technology"),
    ("Reuters", "Reuters"),
]

# X allows ~30 embed requests per window per IP; take a rotating batch each run.
X_PER_RUN = 8

RSS_FEEDS: list[tuple[str, str]] = [
    ("https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", "The Verge"),
    ("https://feeds.arstechnica.com/arstechnica/technology-lab", "Ars Technica"),
    ("https://www.wired.com/feed/tag/ai/latest/rss", "WIRED"),
    ("https://www.technologyreview.com/topic/artificial-intelligence/feed", "MIT Technology Review"),
    ("https://venturebeat.com/category/ai/feed/", "VentureBeat"),
]

GOOGLE_NEWS_QUERIES: list[str] = [
    "artificial intelligence",
    "OpenAI",
    "Anthropic Claude",
    "Google Gemini",
    "Nvidia AI chips",
    "AI regulation",
]

# Hacker News stories about AI with at least this many points.
HN_QUERIES: list[str] = ["AI", "LLM", "OpenAI", "Anthropic"]
HN_MIN_POINTS = 50
