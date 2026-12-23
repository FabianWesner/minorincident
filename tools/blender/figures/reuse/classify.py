"""Conservative reuse plan for every reference; separate shape does not authorize scan geometry."""
import json
from pathlib import Path
ROOT = Path(__file__).resolve().parents[4]
REFS = Path('/Users/wesner/Workspace/mi-figurebench/refs/index.json')
OUT = Path('/Users/wesner/Workspace/mi-figurebench/results/reuse-experiment')

def classify(key):
    k = key.removeprefix('turned.')
    if k != key:
        base, _, _ = classify(k)
        return base, 'reuse', 'Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts.'
    species = k.split('.')[-1]
    if species in ('elephant','flamingo','gorilla','lion','lioness','monkey','zebra'):
        base = 'amb.lion' if species == 'lioness' else 'amb.' + species
        return base, 'reuse' if k != base else 'separate-shape', 'Reuse healthy species geometry for infected palette; lioness removes mane.' if k != base else 'Species anatomy, silhouette and joint layout cannot fit a pedestrian; author one reusable species base.'
    if k in ('corgi.trellis','hound-brown','inf.dog','inf.dog-k9'):
        base = 'hound-brown'
        return base, 'separate-shape' if k == base else 'reuse', 'Corgi changes leg/back proportions; infected/K9 change palette, ears and gear. Quadruped base has a different skeleton from pedestrians. Existing TRELLIS corgi is reference only; do not reuse its geometry.'
    if k == 'courier-male.trellis':
        return 'npc.civilian-adult-m', 'reuse', 'Reuse code-built adult body; adapt hands/grips, proportions, face, outfit and backpack. Existing TRELLIS courier geometry excluded.'
    if k in ('inf.brute','inf.bloated','inf.mega-alpha'):
        return k, 'separate-shape', {'inf.brute':'Extreme shoulder/forearm mass needs one heavyweight base, reusable for other brutes.', 'inf.bloated':'Large distended belly and short wide limb clearance need one obese base.', 'inf.mega-alpha':'Extreme scale, skull and asymmetric anatomy need one giant base; preserve its gameplay rig.'}[k]
    if k == 'npc.civilian-kid':
        return k, 'separate-shape', 'Child head/body ratio and limb proportions justify one reusable child body, rather than a uniformly scaled adult.'
    if 'mr-okafor' in k or 'elderly' in k:
        return 'npc.civilian-elderly', 'reuse', 'Reuse authored elderly body, beret, glasses and vest; aftermath changes wounds/palette only. No new shape.'
    if k.startswith('inf.alpha'):
        return 'npc.civilian-adult-m', 'reuse', 'Reuse adult skeleton/body with larger proportions; hoodie/suit/worker/fire are clothing, hat and skin changes.'
    if any(w in k for w in ('adult-f','woman','suburban-mom','nurse','mia','rosa','alvarez','lab-tech-b','depot-clerk')):
        return 'npc.civilian-adult-f', 'reuse', 'Reuse female face/body and hands; swap skirt for shared trouser legs where needed; change hair, footwear, clothing and palette.'
    if any(w in k for w in ('delivery','firefighter','guard','police','riot','hazmat','pilot','paramedic','armored')):
        return 'inf.delivery-driver', 'reuse', 'Reuse authored uniformed adult body; change uniform, hat/helmet, armor and palette. Bulky gear is an attached clothing slot.'
    return 'npc.civilian-adult-m', 'reuse', 'Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy.'

if __name__ == '__main__':
    index = json.loads(REFS.read_text())
    data = {k:dict(zip(('base','decision','reason'),classify(k))) for k in index}
    OUT.mkdir(parents=True,exist_ok=True)
    (OUT/'classification.json').write_text(json.dumps(data,indent=2)+'\n')
    # Keep a versioned copy of the complete planning decision in this experiment.
    Path(__file__).with_name('classification.json').write_text(json.dumps(data,indent=2)+'\n')
    print(len(data), 'figures classified')
