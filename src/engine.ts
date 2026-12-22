import { demoGlyphs, markOver, MATH_SIGNS, SCRIPTS, scriptGlyph } from './demo';
import { smooth, textMargins, textLines, type Drawing, type Note, type Profile, type PlacedGlyph, type Glyph, type RasterInk, type Stroke } from './model';
import { formulaBoxes, formulaRanges, type Pen } from './formula';
import { freeLine, vary } from './natural';
import { composeWord, profileStyle } from './contextual';
import { connect, endpoints } from './joins';
export function random(seed: number) { let a=seed|0; return ()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;}; }
export const missingGlyph: Glyph = {source:'demo',advance:58,strokes:[[{x:5,y:12},{x:46,y:12},{x:46,y:79},{x:5,y:79},{x:5,y:12}],[{x:12,y:22},{x:39,y:69}]]};
/** Simple strokes (dashes, apostrophes, quotes, dots): the demo forms look like anyone's, so they are not reported as missing. */
const SIMPLE_MARKS=new Set(Array.from('•-–—‐\'’‘´`"„“”‚/…·'));
type LayoutCore={glyphs:PlacedGlyph[];highlights:Highlight[];pages:number;missing:string[];fallback:string[];originalWords:number;contextualWords:number;rasterWords:number};
// Layout only depends on text, settings and profiles. Caching it keeps typing,
// selecting and drawing free of lag even for long documents.
const layoutCache=new WeakMap<Profile[],Map<string,LayoutCore>>();
// Within a word, the writer's own letters are joined with a short pen stroke
// whenever exit and entry lie close together, so words read as one movement.
function joinStroke(prev:Glyph,cur:Glyph,gap=0):Stroke|undefined{
 if(prev.source!=='pen'||cur.source!=='pen')return;
 // Only exits in the lower half of the letter body join: a t crossbar, the top of an r or
 // any stroke end high up is never stretched into an invented line to the next letter.
 const exit=endpoints(prev.strokes,'exit').filter(e=>e.point.y>=56&&e.point.y<=92).reduce<ReturnType<typeof endpoints>[number]|undefined>((best,e)=>!best||e.point.x>best.point.x?e:best,undefined);
 const entry=endpoints(cur.strokes,'entry').reduce<ReturnType<typeof endpoints>[number]|undefined>((best,e)=>!best||e.point.x<best.point.x?e:best,undefined);
 if(!exit||!entry||exit.point.x<prev.advance*.6||entry.point.x>cur.advance*.4)return;
 if(entry.point.y<28||entry.point.y>92)return;
 const start={...exit,point:{...exit.point,x:exit.point.x-prev.advance-gap}},distance=Math.hypot(entry.point.x-start.point.x,entry.point.y-start.point.y);
 if(distance<1.5||distance>26+gap)return;
 return connect(start,entry,0);
}
/**
 * Text as it is pasted from anywhere (AI chats, websites, PDFs, notes): keeps every line break,
 * empty line, indent, list and table, but removes the formatting characters that are not meant
 * to be written by hand (**bold**, # headings, `code`, > quotes, [links](…), invisible characters).
 */
/** Emojis cannot be written with a pen: ticks and arrows become signs, the others are left out. */
const EMOJI: Record<string,string> = {'✅':'✓','☑':'✓','✔':'✓','❌':'✗','✖':'✗','❎':'✗','➡':'→','👉':'→','⬅':'←','⬆':'↑','⬇':'↓','⭐':'★','🌟':'★','➕':'+','➖':'-','➗':'÷','❗':'!','❓':'?','❕':'!','❔':'?'};
const withoutEmoji = (text: string) => !/[\p{Extended_Pictographic}\u20e3\u{1f1e6}-\u{1f1ff}]/u.test(text) ? text : text.replace(/\ufe0f?\u20e3/g, '')
  .replace(/(\p{Extended_Pictographic}|[\u{1f1e6}-\u{1f1ff}])[\ufe0f\u{1f3fb}-\u{1f3ff}]*( ?)/gu, (_m, c, space) => EMOJI[c] ? EMOJI[c] + space : demoGlyphs[c] ? c + space : '').replace(/\ufe0f/g, '');
export function cleanText(text: string) { return cleanLines(text).map(l => l.text).join('\n'); }
function cleanLines(text: string) {
  return withoutEmoji(text).normalize('NFC').replace(/\r\n?|[\u2028\u2029\u0085]/g, '\n').replace(/[\u00a0\u202f\u2007]/g, ' ').replace(/[\u200b-\u200d\u2060\ufeff]/g, '')
    .split('\n').map(line => {
      if (/^\s*```/.test(line)) return null;
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) return { text: '', marked: false }; // horizontal rule
      // "# Title" or a line that is bold as a whole is meant as a heading.
      const marked = /^\s{0,3}#{1,6}\s+\S/.test(line) || /^\s*(\*\*|__)[^*_]+\1:?\s*$/.test(line);
      return { marked, text: line
        .replace(/^(\s{0,3})#{1,6}\s+/, '$1').replace(/\s+#+\s*$/, '')
        .replace(/^(\s*)>\s?/, '$1')
        .replace(/^(\s*)\+(?=\s)/, '$1-')
        .replace(/\*\*(\S(?:.*?\S)?)\*\*/g, '$1').replace(/__(\S(?:.*?\S)?)__/g, '$1')
        .replace(/(^|[^\p{L}\p{N}*])\*(?!\s)([^*\n]*?[^\s*])\*(?![\p{L}\p{N}*])/gu, '$1$2')
        .replace(/(^|[^\p{L}\p{N}_∑∏∫)\]])_(?![\s(])([^_\n]*?[^\s_])_(?![\p{L}\p{N}_])/gu, '$1$2')
        .replace(/`([^`\n]+)`/g, '$1')
        .replace(/!?\[([^\]\n]+)\]\([^)\n]*\)/g, '$1')
        .replace(/\\([\\`*_{}[\]()#+\-.!|>])/g, '$1') };
    }).filter((line): line is { text: string; marked: boolean } => line !== null);
}
/**
 * Lines of the (cleaned) text that are headings: marked as such ("# …", a bold line), or a short
 * line without closing punctuation that starts a block (first line or after an empty line)
 * and is followed by more text — the way headings look in homework and notes.
 */
export function headingLines(text: string) {
  const lines = cleanLines(text), out = new Set<number>();
  lines.forEach(({ text: t0, marked }, i) => {
    const t = t0.trim(); if (!t) return;
    if (marked) { out.add(i); return; }
    const words = t.split(/\s+/).length, rest = lines.slice(i + 1).some(l => l.text.trim());
    if (t.length > 70 || words > 9 || !rest || /[.,;!?…]$/.test(t) || /^([-•*·]|\d+[.)]|\p{L}[.)])\s/u.test(t) || /^\|/.test(t)) return;
    if (i > 0 && lines[i - 1].text.trim()) return;
    out.add(i);
  });
  return out;
}
export type Highlight = { page: number; x: number; y: number; width: number; height: number };
/** Table rows written as "| a | b |"; a row of dashes ("|---|---|") only separates the header. */
const TABLE_ROW=/^[ \t]*\|.*\|[ \t]*$/,TABLE_RULE=/^[ \t|:\-]+$/;
export const tableCells=(row:string)=>row.trim().slice(1,-1).split('|').map(c=>c.trim());
function layoutCore(note: Note, profiles: Profile[]):LayoutCore {
 const s=note.settings,profile=profiles.find(p=>p.id===s.profileId),rand=random(s.seed),/* its own sequence: the shape of letters never moves the lines */hand=random(s.seed^0x5bd1e995),style=profile?profileStyle(profile):null,rows=textLines(s);
 const glyphs:PlacedGlyph[]=[], missing=new Set<string>(), fallback=new Set<string>();
 const margins=textMargins(s),spacing=(s.letterSpacing||0)/100,mess=Math.max(0,Math.min(100,s.messiness||0))/100;
 // Letters inside a word are always joined (cursive); the word gap is the document setting.
 const wordGap=s.wordSpacing;
 let size=s.size/100,lh=s.lineHeight,paging=true,tracking=false,curLine=0;
 // Headings to mark with the highlighter: one bar per written line of a heading.
 const heads=s.highlightHeadings?headingLines(note.renderedText):new Set<number>(),bars=new Map<string,Highlight>();
 const last=Math.max(rows.first+lh,rows.last-(s.linesBottom||0)*lh),top=Math.min(last-lh,rows.first-80*size+(s.linesTop||0)*lh),firstTop=Math.min(last-lh,top+(s.linesFirstPage||0)*lh);
 let left=margins.left,right=margins.right,x=left,y=firstTop,page=0,index=0,originalWords=0,contextualWords=0,rasterWords=0,indent=left,lineStart=true,bullet=false;
 // Line starts wander a little to the right, as much as set (up to about 4 mm).
 const shift=(s.lineStartShift||0)/100*16,lineStart0=()=>tracking&&shift?rand()*shift:0;
 let lastShift=0;
 // Tall formulas (a fraction in a fraction) need more room than one line: how far the ink of this and the previous line reaches.
 let lineFrom=0,lineDown=0,prevDown=0,raised=0,pageTop=true;
 /** Something is written on this line already (a line that starts a little further right is still empty). */
 const begun=()=>x>indent&&glyphs.length>lineFrom;
 const nextLine=()=>{prevDown=Math.max(glyphs.length>lineFrom?Math.max(lineDown,24*size):0,prevDown-lh);lineDown=0;raised=0;lineFrom=glyphs.length;};
 const line=()=>{nextLine();lastShift=lineStart0();x=indent+lastShift;y+=lh;pageTop=false;if(paging&&y+80*size>last){page++;y=top;prevDown=0;pageTop=true;}};
 /** Moves the current line down by whole lines until `up` fits below the line before (and `down` onto the page). */
 const room=(up:number,down:number)=>{
  const move=(dy:number,to:number)=>{for(const g of glyphs.slice(lineFrom)){g.page=to;g.y+=dy;g.strokes=g.strokes.map(st=>st.map(p=>({...p,y:p.y+dy})));if(g.raster)g.raster={...g.raster,y:g.raster.y+dy};}for(const b of bars.values())if(b.page===page&&Math.abs(b.y-(y+14*size))<.5){b.page=to;b.y+=dy;}y+=dy;page=to;};
  const free=pageTop&&paging?y+80*size-6:lh-prevDown-15*size+raised;
  if(up*size>free){const by=Math.ceil((up*size-free)/lh)*lh;raised+=by;move(by,page);}
  if(paging&&!pageTop&&y+80*size+Math.max(0,down*size-lh*.45)>last+.5){prevDown=0;pageTop=true;const start=top+Math.max(0,Math.ceil((up*size+6-top-80*size)/lh))*lh;move(start-y,page+1);}
  lineDown=Math.max(lineDown,down*size);
 };
 const ink=(strokes:Stroke[])=>{const pts=strokes.flat(),minX=Math.min(...pts.map(p=>p.x)),minY=Math.min(...pts.map(p=>p.y));glyphs.push({id:String(index++),char:'',page,strokes,x:minX,y:minY,width:Math.max(1,Math.max(...pts.map(p=>p.x))-minX),height:Math.max(1,Math.max(...pts.map(p=>p.y))-minY),fallback:false,unsupported:false});};
 /** Notes letters that come from the replacement font or cannot be written at all. */
 const check=(char:string,glyph:Glyph)=>{
  const isFallback=s.profileId!=='demo'&&glyph.source==='demo'&&!SIMPLE_MARKS.has(char)&&!MATH_SIGNS.has(char);
  const unsupported=glyph===missingGlyph||(!demoGlyphs[char]&&!profile?.glyphs[char]?.length&&glyph.source==='demo'&&!profile?.words?.some(w=>w.text.includes(char)));
  if(isFallback)fallback.add(char);if(unsupported)missing.add(char);return {isFallback,unsupported};
 };
 const pen:Pen={gap:spacing,space:wordGap,rand:hand,line:(x1,y1,x2,y2)=>freeLine(x1,y1,x2,y2,hand),smooth,glyphs:text=>{
  const chars=Array.from(text),word=profile?composeWord(text,profile,rand).glyphs:[],own=word.some(g=>g.raster||g.hiddenByRaster)?[]:word;
  const out=chars.map((c,i)=>own[i]||(demoGlyphs[c]||[missingGlyph])[0]);
  const varied=out.map((g,i)=>g.glue||out[i-1]?.glue?g:vary(g,hand,1.35+mess));
  chars.forEach((c,i)=>{const over=i>0&&markOver(c,varied[i-1]);if(over)varied[i]=over;});return varied;
 }};
 /** Writes a formula (fractions, roots, exponents …); a long one is broken between its parts. */
 const formula=(source:string)=>{
  let boxes=formulaBoxes(source,pen);const v=1+mess*2.5,total=boxes.reduce((n,b)=>n+b.w,0)*size;
  if(begun()&&x+total>right)line();
  // Wider than a whole line and unbreakable: write it smaller rather than over the margin.
  const widest=Math.max(...boxes.map(b=>b.w))*size,fit=Math.min(1,(right-indent)/Math.max(1,widest));
  // The writing drifts a little up or down along a long formula.
  const drift=(hand()-.5)*Math.min(.024,7*size/Math.max(1,total)*4);let run=0;
  for(const box of boxes){
   const scale=size*fit;
   if(begun()&&x+box.w*scale>right){line();run=0;}
   if(box.parts.length||box.lines.length)room(box.up*fit,box.down*fit);
   const baseline=y+80*size+run*drift;
   for(const part of box.parts){
    const {isFallback,unsupported}=check(part.char,part.glyph),k=part.k*scale,jy=(rand()-.5)*4*v*k+part.x*scale*drift,jx=mess?(rand()-.5)*8*mess*k:0,px=x+part.x*scale+jx,py=baseline+part.y*scale+jy;
    glyphs.push({id:String(index++),char:part.char,page,strokes:part.glyph.strokes.map(st=>st.map(p=>({x:px+p.x*k,y:py+(p.y-80)*k,p:p.p}))),x:px,y:py-80*k,width:Math.max(1,part.glyph.advance*k),height:s.size*1.2*part.k*fit,fallback:isFallback,unsupported});
   }
   for(const stroke of box.lines)ink([stroke.map(p=>({...p,x:x+p.x*scale,y:baseline+p.y*scale+p.x*scale*drift}))]);
   x+=box.w*scale;run+=box.w*scale;
  }
 };
 /** Writes running text between left and right, wrapping words and starting new lines/pages. */
 const flow=(text:string)=>{
  // "* ", "- " or "• " at the start of a line is a list item: write a real
  // handwritten dot and indent wrapped lines under the text, not the dot.
  let numbered=0;
  const prepared=cleanText(text).replace(/^([ \t]*)[*\-•·▪◦](?=[ \t])/gm,'$1•'),tokens:(string|{formula:string})[]=[];
  const words=(part:string)=>{for(const w of part.match(/[\p{L}\p{N}\p{M}]+|\s+|[^\p{L}\p{N}\s]/gu)||[])tokens.push(w);};
  prepared.split('\n').forEach((row,n)=>{let at=0;const br=n?'\n':'';const ranges=formulaRanges(row);if(!ranges.length){words(br+row);return;}
   words(br+row.slice(0,ranges[0][0]));at=ranges[0][0];for(const [a,b] of ranges){if(a>at)words(row.slice(at,a));tokens.push({formula:row.slice(a,b)});at=b;}if(at<row.length)words(row.slice(at));});
  for(let n=0;n<tokens.length;n++) {const token=tokens[n];
   if(typeof token!=='string'){lineStart=bullet=false;numbered=0;formula(token.formula);continue;}
   if(/^\s+$/.test(token)){for(const c of token){index++;if(c==='\n'){indent=left;lineStart=true;numbered=0;if(tracking)curLine++;line();}else x+=(c==='\t'?wordGap*4:wordGap)*size;}
    // Wrapped lines stay under the text: after a list dot or number ("1." "a)"), and for indented lines.
    if(bullet||numbered===2||lineStart){indent=lineStart?x-lastShift:x;bullet=false;numbered=0;}continue;}
   if(lineStart){bullet=token==='•';numbered=/^(\d{1,3}|\p{L})$/u.test(token)?1:0;lineStart=false;}
   else if(numbered===1)numbered=token==='.'||token===')'?2:0;
   else numbered=0;
   const chars=Array.from(token),word=profile?composeWord(token,profile,rand):null;
   if(chars.length>1&&word?.kind==='original')originalWords++;if(chars.length>1&&word?.kind==='contextual')contextualWords++;if(word?.glyphs.some(g=>g.raster))rasterWords++;
   // Raised/lowered characters use the writer's own glyph of the base character (a 6 for ₆), small and shifted.
   const sources=chars.map((c,i)=>{const sc=SCRIPTS[c];if(sc&&profile){const base=composeWord(sc.base,profile,rand).glyphs[0];if(base&&!base.raster)return scriptGlyph(base,sc.kind);}return word?.glyphs[i]||(demoGlyphs[c]||[missingGlyph])[0];});
   // No two letters are exact copies. Letters that were written together as one movement stay as they are.
   sources.forEach((g,i)=>{if(!g.glue&&!sources[i-1]?.glue)sources[i]=vary(g,hand,(profile?.glyphs[chars[i]]?.length||0)>1?.7:1.25);});
   chars.forEach((c,i)=>{const over=i>0&&markOver(c,sources[i-1]);if(over)sources[i]=over;});
   const width=sources.reduce((n,g)=>n+g.advance*size,0);
   // A word moves to the next line as a whole, together with the full stop or comma behind it.
   let tail=0;for(let k=n+1;typeof tokens[k]==='string'&&/^[.,;:!?)\]%“”"…]$/.test(tokens[k] as string);k++)tail+=(demoGlyphs[tokens[k] as string]?.[0].advance||20)*size;
   const closing=/^[.,;:!?)\]%“”"…]$/.test(token)&&n>0&&!/^\s+$/.test(String(tokens[n-1]));
   if(begun()&&!closing&&x+width*(1+spacing)*(1+.03*(1+mess*2.5))+tail>right)line();
   if(prevDown>lh-93*size)room(78,0);
   const v=1+mess*2.5,scale=size*(1+(rand()-.5)*.06*v),angle=(rand()-.5)*.035*v,wordY=(rand()-.5)*Math.min(2.5,style?.baselineSpread||2.5)*v;
   const cos=Math.cos(angle),sin=Math.sin(angle);let wordOffset=0;
   for(let i=0;i<chars.length;i++) {
     const char=chars[i],id=String(index++),glyph=sources[i],advance=glyph.advance*scale;
     let wrapped=false;if(begun()&&!closing&&x+advance>right){line();wordOffset=0;wrapped=true;}
     const letterY=glyph.source==='pen'?(mess?(rand()-.5)*16*mess*size:0):(rand()-.5)*3*v;
     const letterX=mess?(rand()-.5)*10*mess*size:0;
     const glued=i>0&&!!sources[i-1].glue,join=i>0&&!wrapped&&!glued&&!SCRIPTS[char]&&!SCRIPTS[chars[i-1]]?joinStroke(sources[i-1],glyph,sources[i-1].advance*spacing):undefined,local=join?[...glyph.strokes,join]:glyph.strokes;
     const baseline=y+80*size+wordY+letterY;
     const strokes=local.map(stroke=>stroke.map(p=>({x:x+letterX+(p.x*cos-(p.y-80)*sin+wordOffset*(cos-1))*scale,y:baseline+((p.y-80)*cos+(p.x+wordOffset)*sin)*scale,p:p.p})));
     const {isFallback,unsupported}=check(char,glyph);
     const raster=glyph.raster?{...glyph.raster,x:x+glyph.raster.x*scale,y:y+80*size+(glyph.raster.y-80)*scale+wordY,width:glyph.raster.width*scale,height:glyph.raster.height*scale}:undefined;
     if(tracking&&heads.has(curLine)){const key=`${curLine}:${page}:${Math.round(y)}`,top=y+80*size-66*size,bar=bars.get(key);if(bar){bar.width=Math.max(bar.width,x+advance-bar.x);}else bars.set(key,{page,x,y:top,width:advance,height:78*size});}
     glyphs.push({id,char,page,strokes,x,y,width:raster?.width||advance,height:raster?.height||s.size*1.2,fallback:isFallback,unsupported,raster,hiddenByRaster:glyph.hiddenByRaster});
     const gap=glyph.glue?0:spacing;x+=advance*(1+gap);wordOffset+=glyph.advance*(1+gap);
   }
  }
 };
 /** Writes text into a box without changing the running position (cells, worksheet fields). */
 const boxed=(text:string,l:number,r:number,startY:number,onPage:number)=>{
  const saved={left,right,x,y,page,indent,lineStart,bullet,paging,tracking,lineFrom,lineDown,prevDown,raised,pageTop};
  left=indent=x=l;right=r;y=startY;page=onPage;lineStart=true;bullet=false;paging=false;tracking=false;lineFrom=glyphs.length;lineDown=0;prevDown=0;raised=0;pageTop=false;
  const from=glyphs.length;flow(text);const lines=Math.round((y-startY)/lh)+1,deep=lineDown>lh*.2;
  ({left,right,x,y,page,indent,lineStart,bullet,paging,tracking,lineFrom,lineDown,prevDown,raised,pageTop}=saved);
  return {from,lines,deep};
 };
 const naturalWidth=(text:string)=>{const keep=index,{from}=boxed(text,0,1e7,0,0),w=glyphs.slice(from).reduce((m,g)=>Math.max(m,g.x+g.width),0);glyphs.length=from;index=keep;return w;};
 /** A table: column widths from the content, text wrapped inside cells, rules drawn by hand. */
 const table=(lines:string[])=>{
  const body=lines.filter(l=>!TABLE_RULE.test(l)).map(tableCells),cols=Math.max(...body.map(r=>r.length));
  if(!body.length)return;
  const pad=Math.max(6,s.wordSpacing*size*.6),avail=right-left;
  // Words vary a little in size each time they are written: leave some room so a cell does not wrap by surprise.
  const natural=Array.from({length:cols},(_,c)=>Math.max(...body.map(r=>r[c]?naturalWidth(r[c])*1.1+4:0))+pad*2);
  const total=natural.reduce((a,b)=>a+b,0),floor=avail/cols*.45;
  let widths=total<=avail?natural:natural.map(w=>Math.max(floor,w*avail/total));
  const sum=widths.reduce((a,b)=>a+b,0);if(sum>avail)widths=widths.map(w=>w*avail/sum);
  const edges=widths.reduce<number[]>((e,w)=>[...e,e.at(-1)!+w],[left]);
  if(begun())line();
  for(let r=0;r<body.length;r++){
   for(let attempt=0;attempt<2;attempt++){
    const from=glyphs.length,keep=index;let used=1,tall=false;
    for(let c=0;c<cols;c++){const cell=body[r][c];if(cell){const b=boxed(cell,edges[c]+pad,edges[c+1]-pad,y,page);used=Math.max(used,b.lines);tall=tall||b.deep;}}
    // Fractions and matrices: the row becomes as high as its ink needs and everything stands in its middle.
    if(tall){const ys=glyphs.slice(from).flatMap(g=>g.strokes.flat().map(p=>p.y)),y1=Math.min(...ys),y2=Math.max(...ys);
     used=Math.max(used,Math.ceil((y2-y1+10)/lh));const dy=y+80*size-lh*.72+(used*lh-(y2-y1))/2-y1;
     for(const g of glyphs.slice(from)){g.y+=dy;g.strokes=g.strokes.map(st=>st.map(p=>({...p,y:p.y+dy})));if(g.raster)g.raster={...g.raster,y:g.raster.y+dy};}}
    const baseline=y+80*size,topRule=baseline-lh*.72,bottomRule=baseline+(used-1)*lh+lh*.28;
    if(attempt===0&&paging&&y+(used-1)*lh+80*size>last&&y>top){glyphs.length=from;index=keep;page++;y=top;continue;}
    ink([freeLine(edges[0],topRule,edges[cols],topRule,hand,size)]);
    for(const e of edges)ink([freeLine(e,topRule,e,bottomRule,hand,size)]);
    if(r===body.length-1||y+used*lh+80*size>last)ink([freeLine(edges[0],bottomRule,edges[cols],bottomRule,hand,size)]);
    y+=(used-1)*lh;x=indent;line();break;
   }
  }
 };
 // Plain paragraphs flow; blocks of "| … |" lines become tables. On a worksheet the text goes into the fields instead.
 const worksheet=s.paper==='custom'&&(note.fields||[]).some(f=>f.role!=='header');
 const blocks=worksheet?[]:cleanText(note.renderedText).split('\n');
 // "|x-3| = |y|" also starts and ends with a bar: a table has at least two such lines with two cells each, or a line of dashes.
 const isTable=(i:number)=>{if(!TABLE_ROW.test(blocks[i])||(i>0&&TABLE_ROW.test(blocks[i-1])&&!TABLE_RULE.test(blocks[i])))return false;let end=i;while(end<blocks.length&&TABLE_ROW.test(blocks[end]))end++;const rows=blocks.slice(i,end);return rows.some(r=>TABLE_RULE.test(r)&&/-/.test(r))||(rows.length>1&&rows.every(r=>tableCells(r).length>1));};
 for(let i=0;i<blocks.length;){
  if(isTable(i)){const start=i;while(i<blocks.length&&TABLE_ROW.test(blocks[i]))i++;table(blocks.slice(start,i));index++;continue;}
  const start=i++;while(i<blocks.length&&!isTable(i))i++;
  const text=blocks.slice(start,i).join('\n')+(i<blocks.length?'\n':'');tracking=true;curLine=start;flow(text);tracking=false;
 }
 // Worksheet answers: each field's text is written into its box, as large as the box allows
 // (never larger than the document's font size). The ink never leaves the box: what is written is
 // measured, made smaller until it fits, and as a last resort scaled into the box.
 const inkBox=(from:number)=>{let x1=Infinity,y1=Infinity,x2=-Infinity,y2=-Infinity;for(const g of glyphs.slice(from)){for(const st of g.strokes)for(const p of st){if(p.x<x1)x1=p.x;if(p.x>x2)x2=p.x;if(p.y<y1)y1=p.y;if(p.y>y2)y2=p.y;}if(g.raster){x1=Math.min(x1,g.raster.x);y1=Math.min(y1,g.raster.y);x2=Math.max(x2,g.raster.x+g.raster.width);y2=Math.max(y2,g.raster.y+g.raster.height);}}return x1===Infinity?null:{x1,y1,x2,y2};};
 const moveInk=(from:number,map:(p:{x:number;y:number})=>{x:number;y:number})=>{for(const g of glyphs.slice(from)){g.strokes=g.strokes.map(st=>st.map(p=>({...p,...map(p)})));const o=map({x:g.x,y:g.y});g.x=o.x;g.y=o.y;if(g.raster){const r=map({x:g.raster.x,y:g.raster.y}),r2=map({x:g.raster.x+g.raster.width,y:g.raster.y+g.raster.height});g.raster={...g.raster,x:r.x,y:r.y,width:r2.x-r.x,height:r2.y-r.y};}}};
 (note.fields||[]).forEach((field,n)=>{
  if(!field.text.trim())return;
  const base=index,keepSize=size,keepLh=lh,pad=Math.min(10,Math.max(2,field.width*.03)),edge=s.penWidth/2+1;
  const box={x1:field.x+edge,y1:field.y+edge,x2:field.x+field.width-edge,y2:field.y+field.height-edge};
  index=10000000+n*100000;
  let done=false;
  if(field.rows&&field.rows>1){
   // Ruled answer area: one line of text on each printed line, if it fits that way.
   // Too much text for the lines: write a little smaller (down to 60 %) before leaving the lines.
   const row=field.height/field.rows;lh=row;
   for(let f=Math.min(s.size,row/1.15);!done&&f>=Math.min(s.size,row/1.15)*.6;f*=.92){
    size=f/100;
    const {from,lines}=boxed(field.text,field.x+pad,field.x+field.width-pad,field.y+row-Math.max(1.2,row*.05)-80*size,field.page),b=inkBox(from);
    if(b&&lines<=field.rows&&b.x1>=box.x1&&b.x2<=box.x2&&b.y1>=box.y1&&b.y2<=box.y2+row*.45)done=true;else glyphs.length=from;
   }
  }
  let f=Math.min(s.size,field.height/1.15),from=glyphs.length;
  for(let k=0;!done&&k<40;k++){
   size=f/100;lh=f*1.25;from=glyphs.length;
   const {lines}=boxed(field.text,field.x+pad,field.x+field.width-pad,field.y,field.page),b=inkBox(from);
   if(!b){done=true;break;}
   const bw=b.x2-b.x1,bh=b.y2-b.y1;
   if((bw<=box.x2-box.x1&&bh<=box.y2-box.y1)||f<2.5){
    // One line sits in the middle of the box, several lines start at the top.
    // On an answer line the writing stands on the printed line (descenders may cross it); boxes and cells stay centred.
    const onLine=field.kind!=='cell'&&lines===1,lineY=field.y+field.height-Math.max(1.2,field.height*.06);
    const dy=onLine?Math.max(box.y1-b.y1,lineY-(field.y+80*size)):(lines>1?box.y1:box.y1+(box.y2-box.y1-bh)/2)-b.y1,dx=b.x1<box.x1?box.x1-b.x1:b.x2>box.x2?box.x2-b.x2:0;
    moveInk(from,p=>({x:p.x+dx,y:p.y+dy}));done=true;break;
   }
   glyphs.length=from;f*=.9;
  }
  // Last resort (very long text, tiny box): scale everything into the box.
  const b=inkBox(from);
  const below=field.kind!=='cell'?(field.rows?field.height/field.rows:field.height)*.45:0;
  if(b&&(b.x1<box.x1-.01||b.x2>box.x2+.01||b.y1<box.y1-.01||b.y2>box.y2+below+.01)){const k=Math.min(1,(box.x2-box.x1)/Math.max(1,b.x2-b.x1),(box.y2-box.y1)/Math.max(1,b.y2-b.y1));moveInk(from,p=>({x:box.x1+(p.x-b.x1)*k,y:box.y1+(p.y-b.y1)*k}));}
  size=keepSize;lh=keepLh;index=base;
 });
 const highlights=[...bars.values()].map(b=>({...b,x:b.x-3,width:b.width+6}));
 return {glyphs,highlights,pages:page+1,missing:[...missing],fallback:[...fallback],originalWords,contextualWords,rasterWords};
}
/** First page only, without touching the layout cache (library covers). */
export function firstPageLayout(note: Note, profiles: Profile[]) {
 const short={...note,renderedText:note.renderedText.slice(0,3000)};
 return layoutCore(short,profiles).glyphs.filter(g=>g.page===0);
}
export function layout(note: Note, profiles: Profile[]) {
 let cache=layoutCache.get(profiles);if(!cache){cache=new Map();layoutCache.set(profiles,cache);}
 const key=JSON.stringify(note.settings)+'\u0000'+note.renderedText+'\u0000'+JSON.stringify(note.fields||[]);let core=cache.get(key);
 if(!core){core=layoutCore(note,profiles);/* a long document can take hundreds of MB per layout: keep only a few */if(cache.size>=3)cache.delete(cache.keys().next().value!);cache.set(key,core);}
 const lastInk=[...note.annotations,...(note.drawings||[]),...(note.fields||[])].reduce((n,a)=>Math.max(n,a.page),0);
 const templatePages=note.settings.paper==='custom'?note.settings.templatePages||0:0;
 return {...core,pages:Math.max(core.pages,lastInk+1,templatePages)};
}
export function resolvedDrawingInk(d:Drawing):{points:Stroke;color:string}[]{
 if(d.deleted)return [];
 return d.strokes.flatMap((stroke,index)=>d.hiddenStrokes?.includes(index)?[]:[{points:stroke.map(point=>({...point,x:d.x+point.x*d.scale,y:d.y+point.y*d.scale})),color:d.strokeColors?.[index]||d.color}]);
}
export function resolvedDrawing(d:Drawing): Stroke[] {return resolvedDrawingInk(d).map(ink=>ink.points);}
export function resolvedStrokes(g:PlacedGlyph,note:Note): {strokes:Stroke[];color:string} {
 const edit=note.edits[g.id];return {strokes:edit?.deleted?[]:g.strokes.filter((_,i)=>!edit?.hiddenStrokes?.includes(i)).map(s=>s.map(p=>({...p,x:p.x+(edit?.dx||0),y:p.y+(edit?.dy||0)}))),color:edit?.color||note.settings.color};
}
export function resolvedRaster(g:PlacedGlyph,note:Note):RasterInk|undefined{const edit=note.edits[g.id];return !g.raster||edit?.deleted?undefined:{...g.raster,x:g.raster.x+(edit?.dx||0),y:g.raster.y+(edit?.dy||0)};}
