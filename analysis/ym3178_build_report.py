"""Build report/ym3178_methodology_report.html (+ PDF via headless Chrome) from the markdown and the executed notebook."""
import html, json, pathlib, re, subprocess
import markdown

REPO = pathlib.Path(__file__).resolve().parent.parent
md = (REPO / 'report/ym3178_methodology_report.md').read_text()
CSS = (REPO / 'report/ym3178_report.css').read_text()



FIGS = '''<figure><img src="../figures/ym3178_fig1_truth_map.png" style="max-width:55%"><figcaption>Figure 1. The two observed truths: 121 subway stations (size = entries, 6–12 Oct 2025) and the 36 NYC DOT pedestrian count sites (notebook §5).</figcaption></figure>
<figure><img src="../figures/ym3178_fig2_h1_transit.png" style="max-width:72%"><figcaption>Figure 2. H1: Transit Connectivity of the streets within 400 m of each station vs subway entries in one week.</figcaption></figure>
<figure><img src="../figures/ym3178_fig3_h2_vibrancy.png" style="max-width:72%"><figcaption>Figure 3. H2: Urban Vibrancy score vs people per hour at the 36 count sites.</figcaption></figure>
<figure><img src="../figures/ym3178_fig4_h1_h2_summary.png" style="max-width:72%"><figcaption>Figure 4. H1 and H2 side by side: Spearman ρ with 95 % bootstrap intervals (same values as Table 1).</figcaption></figure>'''
body = markdown.markdown(md, extensions=['tables', 'sane_lists'])
body = body.replace('<h2>6. Limitations', FIGS + '\n<h2>6. Limitations', 1)

nb = json.load(open(REPO / 'analysis/ym3178_final.ipynb'))
app = ['<div class="appendix"><h2>Appendix A · analysis/ym3178_final.ipynb (executed)</h2>']
n = 0
for c in nb['cells']:
    src = ''.join(c['source'])
    if c['cell_type'] == 'markdown':
        app.append('<div class="nbmd">' + markdown.markdown(src, extensions=['tables']) + '</div>')
        continue
    n += 1
    app.append(f'<pre class="code"><span class="cn">[{n}]</span> {html.escape(src)}</pre>')
    for o in c.get('outputs', []):
        t = ''.join(o.get('text', [])) if 'text' in o else ''.join(o.get('data', {}).get('text/plain', []))
        if t.strip():
            app.append(f'<pre class="out">{html.escape(t.rstrip())}</pre>')
app.append('</div>')

out = REPO / 'report/ym3178_methodology_report.html'
out.write_text(f'<!DOCTYPE html><html><head><meta charset="utf-8"><title>ym3178 methodology report</title><style>{CSS}</style></head><body>'
               + body + '\n' + '\n'.join(app) + '</body></html>')
pdf = REPO / 'ym3178_submission/ym3178_methodology_report.pdf'
subprocess.run(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '--headless', '--disable-gpu', '--no-pdf-header-footer',
                f'--print-to-pdf={pdf}', out.as_uri()], check=True, capture_output=True)
print('wrote', out.relative_to(REPO), 'and', pdf.relative_to(REPO))
