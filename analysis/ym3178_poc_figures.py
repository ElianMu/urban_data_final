"""Figures for the proof-of-concept presentation (ym3178).

Reads the build manifests written by the STROLLANE data pipeline and copies the extraction and
cleaning figures the slides quote into web/data/poc.json, so no number on a slide is typed by hand.

Inputs (paths can be overridden with environment variables):
  STROLLANE_DATA  ../strollane-main/data          urban/trees/manifest.json, urban/crime/manifest.json,
                                                   urban/crime/quarantine.json
  STROLLANE_DIMS  ../strollane-live/src/data/dimensions/manhattan/manifest.json
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARENT = os.path.dirname(ROOT)
SD = os.environ.get('STROLLANE_DATA', os.path.join(PARENT, 'strollane-main', 'data'))
DM = os.environ.get('STROLLANE_DIMS', os.path.join(PARENT, 'strollane-live', 'src', 'data', 'dimensions', 'manhattan', 'manifest.json'))

trees = json.load(open(os.path.join(SD, 'urban', 'trees', 'manifest.json')))
crime = json.load(open(os.path.join(SD, 'urban', 'crime', 'manifest.json')))
quar = json.load(open(os.path.join(SD, 'urban', 'crime', 'quarantine.json')))
dims = json.load(open(DM))

ind = {i['key']: i for i in dims['indicators']}
# indicators that enter a score: 'computed' status; 'unavailable' ones were specified but never acquired
computed = [k for k, i in ind.items() if i.get('status') == 'computed']
unavailable = [k for k, i in ind.items() if i.get('status') == 'unavailable']

poc = {
    'segments': dims['segments'],
    'indicators_computed': len(computed),
    'indicators_unavailable': unavailable,
    # cleaning example 1: the tree inventory's "Full" structure includes dead and unknown trees
    'trees_records': trees['records'],
    'trees_dead': trees['conditions']['Dead'],
    'trees_unknown': trees['conditions']['Unknown'],
    'trees_planted_missing': round(trees['missing_fields']['planteddate'], 4),
    # cleaning example 2: NYPD complaints — impossible dates and reports that predate the incident
    'crime_records': crime['records'],
    'crime_unknown_borough': crime['by_borough']['UNKNOWN'],
    'crime_rejected': sum(sum(s['rejected'].values()) for s in crime['sources']),
    'crime_min_source_date': min(s['source_min_occurrence_date'][:10] for s in crime['sources']),
    'crime_quarantined': len(quar),
    # cleaning example 3: missing stays missing, never 0
    'width_coverage': ind['width_ft']['coverage'],
    'sidewalk_coverage': ind['sidewalk_pct']['coverage'],
    'seats_linked': ind['seat_access_m']['notes'][0],
}
json.dump(poc, open(os.path.join(ROOT, 'web', 'data', 'poc.json'), 'w'), indent=1)
print(json.dumps(poc, indent=1))
