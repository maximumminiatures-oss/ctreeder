"""Generate WOFF2 fonts and verify every source outline, metric and hint."""
from pathlib import Path
import json,sys
# Optional authoring dependencies: pip install 'fonttools[woff]==4.69.1'
# Not imported by the game, backend, or production release builder.
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import RecordingPen
R=Path(__file__).resolve().parents[1]/'S3_content';results=[]
for name in ['JBLACK.TTF','Tagesschrift-Regular.ttf']:
 source=R/name;target=source.with_suffix('.woff2')
 before=TTFont(source,recalcTimestamp=False);before.flavor='woff2';before.save(target)
 original=TTFont(source,recalcTimestamp=False);compressed=TTFont(target,recalcTimestamp=False)
 assert original.getGlyphOrder()==compressed.getGlyphOrder()
 assert original.getBestCmap()==compressed.getBestCmap()
 assert original['hmtx'].metrics==compressed['hmtx'].metrics
 assert original['head'].unitsPerEm==compressed['head'].unitsPerEm
 a,b=original.getGlyphSet(),compressed.getGlyphSet()
 for glyph in original.getGlyphOrder():
  x,y=RecordingPen(),RecordingPen();a[glyph].draw(x);b[glyph].draw(y);assert x.value==y.value,(name,glyph)
  if 'glyf' in original:
   first,second=original['glyf'][glyph],compressed['glyf'][glyph]
   assert getattr(first,'program',None) is None or first.program.getBytecode()==second.program.getBytecode(),(name,glyph,'hinting')
 results.append({'source':name,'sourceBytes':source.stat().st_size,'woff2Bytes':target.stat().st_size,'glyphs':len(a),'allOutlinesMetricsCmapAndHintingEqual':True})
print(json.dumps(results,indent=2))
