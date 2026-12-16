# src

Python source code, in the standard `src/` layout so that tests run against the installed package and not against loose files.

| Folder | What it is |
|--------|------------|
| [`textalign/`](textalign/) | The alignment package: split the text, run the aligner, map times back to the words, group words into sentences, export subtitles. |

Install it in editable mode from the repo root:

```bash
pip install -e .
```
