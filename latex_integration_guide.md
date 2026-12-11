# LaTeX Resume Generation Pipeline

## Current application pipeline

The browser editor runs vanilla JavaScript and calls the native Node HTTP server in `server.js`. Local editing updates the HTML preview. The **Export 1-Page PDF** action uses browser printing after fonts and layout are ready.

For LaTeX output, the browser sends the active resume and layout settings to the following endpoints.

| Endpoint | Behavior |
| --- | --- |
| `POST /api/export-latex` | Calls `services/latexGenerator.js` and returns `texSource` |
| `POST /api/compile` | Uses supplied `texSource` or generates it, then runs Tectonic and returns a PDF on success |

The request supports `resume`, `font`, `spacing`, `paperSize`, `sectionOrder`, `enabledSections`, `sectionTitles`, and `customSections`. The browser also has a local LaTeX generator used as a fallback for source export.

Compilation uses a temporary directory. The compiler lookup checks the project root's `tectonic.exe`, `bin/tectonic.exe`, and `tectonic` before the executable on `PATH`. Ensure the host/container can obtain the TeX packages needed by the selected font.

### Typography and formatting

The shared [font catalog](public/js/resumeFonts.js) maps the picker to LaTeX packages. The default **Computer Modern** preset loads `fontenc` with T1 encoding and `lmodern`. It uses bold names and entry headings, small-cap section titles, and italic dates and technology stacks. The browser loads the corresponding bundled Latin Modern files.

Names preserve input capitalization. All section titles use a common size, including custom and continued headings. The browser print path follows the selected A4/Letter size and layout settings. The selected section-divider thickness carries through to generated LaTeX.

### Optional Python prototype

The FastAPI/Jinja2 implementation under `python_backend/` can be started separately on port 8000. The remaining examples in this guide document that prototype and its React client example. Follow the [README](README.md) for the current application's startup commands.

## Python prototype prerequisites

### System Requirements
You must install **Tectonic**, a modern, self-contained LaTeX engine.
*   **macOS:** `brew install tectonic`
*   **Linux (Ubuntu/Debian):** `sudo apt-get install tectonic` or download the binary from their GitHub releases.

### Python Dependencies
Add these to your `requirements.txt`:
```txt
fastapi
uvicorn
jinja2
pydantic
```

## Python prototype backend implementation (FastAPI)

Create a dedicated module for PDF generation (e.g., `services/pdf_generator.py`).

### A. LaTeX Character Sanitizer
Users and AI might generate characters that break LaTeX (like `&`, `%`, `$`). These must be escaped before templating.

```python
import re

def escape_latex(text: str) -> str:
    if not isinstance(text, str):
        return text
    conv = {
        '&': r'\&',
        '%': r'\%',
        '$': r'\$',
        '#': r'\#',
        '_': r'\_',
        '{': r'\{',
        '}': r'\}',
        '~': r'\textasciitilde{}',
        '^': r'\textasciicircum{}',
        '\\': r'\textbackslash{}',
    }
    regex = re.compile('|'.join(re.escape(str(key)) for key in sorted(conv.keys(), key=lambda item: -len(item))))
    return regex.sub(lambda match: conv[match.group()], text)
```

### B. Jinja2 Environment Configuration
LaTeX heavily uses `{` and `}`, which conflicts with default Jinja2 syntax. We configure Jinja2 to use custom delimiters (e.g., `\VAR{...}`).

```python
import jinja2

# Configure Jinja2 to avoid LaTeX syntax conflicts
jinja_env = jinja2.Environment(
    block_start_string=r'\BLOCK{',
    block_end_string='}',
    variable_start_string=r'\VAR{',
    variable_end_string='}',
    comment_start_string=r'\#{',
    comment_end_string='}',
    line_statement_prefix='%%',
    line_comment_prefix='%#',
    trim_blocks=True,
    autoescape=False,
    loader=jinja2.FileSystemLoader('templates/') # Ensure you have a 'templates' folder
)
jinja_env.filters['escape_latex'] = escape_latex
```

### C. The Compilation Endpoint
This endpoint safely generates the PDF in a temporary directory to avoid concurrency issues when multiple users generate resumes at the same time.

```python
from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
import subprocess
import tempfile
import os

router = APIRouter()

@router.post("/compile")
async def compile_resume(resume_data: dict):
    template = jinja_env.get_template("resume_template.tex")
    rendered_tex = template.render(**resume_data)

    # Use a temporary directory for safe concurrent compilation
    with tempfile.TemporaryDirectory() as tmpdir:
        tex_file_path = os.path.join(tmpdir, "resume.tex")
        pdf_file_path = os.path.join(tmpdir, "resume.pdf")

        with open(tex_file_path, "w", encoding="utf-8") as f:
            f.write(rendered_tex)

        # Execute Tectonic compiler
        result = subprocess.run(
            ["tectonic", "resume.tex"],
            cwd=tmpdir,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True
        )

        if result.returncode != 0:
            print(f"Tectonic Error: {result.stderr}")
            raise HTTPException(status_code=400, detail="Failed to compile LaTeX document.")

        # Read the generated PDF
        with open(pdf_file_path, "rb") as f:
            pdf_bytes = f.read()

    return Response(content=pdf_bytes, media_type="application/pdf")
```

## Python prototype template (`templates/resume_template.tex`)

Place this inside a `templates/` folder in your backend directory. Notice the use of `\VAR{}` and `\BLOCK{}`.

```latex
\documentclass[letterpaper,10pt]{article}
\usepackage[margin=0.5in]{geometry}
\usepackage{titlesec}
\usepackage{enumitem}

% Formatting overrides
\titleformat{\section}{\large\bfseries}{}{0em}{}[\titlerule]
\titlespacing*{\section}{0pt}{*1.5}{*1}

\begin{document}
\pagestyle{empty} % Remove page numbers

% Header
\begin{center}
    \textbf{\Huge \VAR{ personal_info.name | escape_latex }} \\
    \vspace{2pt}
    \VAR{ personal_info.email | escape_latex } | \VAR{ personal_info.phone | escape_latex } | \VAR{ personal_info.linkedin | escape_latex }
\end{center}

% Experience Section
\section*{Experience}
\BLOCK{ for job in experience }
\noindent
\textbf{\VAR{ job.company | escape_latex }} \hfill \VAR{ job.location | escape_latex } \\
\textit{\VAR{ job.role | escape_latex }} \hfill \VAR{ job.dates | escape_latex } \\
\begin{itemize}[noitemsep,topsep=0pt,leftmargin=1.2em]
    \BLOCK{ for bullet in job.bullets }
    \item \VAR{ bullet | escape_latex }
    \BLOCK{ endfor }
\end{itemize}
\vspace{4pt}
\BLOCK{ endfor }

% Skills Section
\section*{Skills}
\begin{itemize}[noitemsep,topsep=0pt,leftmargin=1.2em]
    \BLOCK{ for skill_group in skills }
    \item \textbf{\VAR{ skill_group.category | escape_latex }}: \VAR{ skill_group.items | join(', ') | escape_latex }
    \BLOCK{ endfor }
\end{itemize}

\end{document}
```

## Prototype client example (Next.js)

To display the generated PDF, use a debounced fetch request.

```javascript
import { useState, useEffect } from 'react';
import { useDebounce } from 'use-debounce'; // npm install use-debounce

export default function ResumePreview({ resumeData }) {
    const [pdfUrl, setPdfUrl] = useState(null);
    const [debouncedData] = useDebounce(resumeData, 800); // 800ms delay

    useEffect(() => {
        const fetchPdf = async () => {
            try {
                const response = await fetch('/api/compile', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(debouncedData),
                });
                
                if (response.ok) {
                    const blob = await response.blob();
                    const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
                    setPdfUrl(url);
                }
            } catch (error) {
                console.error("Failed to generate PDF:", error);
            }
        };

        if (debouncedData) fetchPdf();

        // Cleanup blob URL to prevent memory leaks
        return () => {
            if (pdfUrl) URL.revokeObjectURL(pdfUrl);
        };
    }, [debouncedData]);

    return (
        <div className="h-full w-full">
            {pdfUrl ? (
                <iframe src={pdfUrl} className="w-full h-full border-none" title="Resume Preview" />
            ) : (
                <div className="flex h-full items-center justify-center">Loading Preview...</div>
            )}
        </div>
    );
}
```