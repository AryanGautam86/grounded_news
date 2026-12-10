"""Entry point for one ingest run: python -m ingest.run [--trigger schedule|manual|external]

fetch all sources -> normalise -> exact dedupe -> embed -> cluster -> summarise
-> check -> repair/fallback -> store -> record ingest_runs (docs/FRD.md section 5.1).
"""

import argparse


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--trigger", default="manual")
    args = parser.parse_args()
    # TODO(step 2): wire the pipeline
    print(f"ingest run (trigger={args.trigger}): not implemented yet")


if __name__ == "__main__":
    main()
