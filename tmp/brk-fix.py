# brk-fix.py: where the late judgement and main's holds moved a line an older break names, the line as it stands now and the same break of it.
_STAY='(one) => guessed(one) <= guessing || taken.has(key(one)),'
_HELD='const held = walk === false ? end : may;'
_BELOW='const below = unsure ? lines({ ...unread }) : [];'
_LINES='beside({ ...how, below: 0, work: 0 }, own, true)'
_LEFT='const leftOut = made.some((one) => one.leftOut);'
_ALL='const all = [...more, ...asBash, ...sooner];'
FIX={
 'c5':{
  'p2':('if (size <= MOST_KEPT) break;','if (size <= 100 * MOST_KEPT) break;'),
  's1b':(_HELD,'const held = walk === false ? end : walk;'),
  'r30':(_BELOW,'const below = lines({ ...unread });'),
  'r34':(_BELOW,'const below: ReturnType<typeof lines> = [];'),
  'r31':(_LINES,'beside({ ...how, work: 0 }, own, true)'),
  'r31b':(_LINES,'beside({ ...how, below: 0 }, own, true)'),
  'r33e':('const { again, soon, met } = reading;\n\t\tif (reading.more) heldFarther(how, reading, lines);','const { again } = reading; const [soon, met] = [false, false];\n\t\tif (reading.more) heldFarther(how, reading, lines);'),
  'r36':('const late = [...soonest, ...below, ...farther];','const late = [...soonest, ...farther];'),
 },
 'council':{
  'c2':('leftOut ||= stay.length < steps.length;','leftOut &&= stay.length < steps.length;'),
  'c3':(_STAY,'(one) => guessed(one) <= guessing,'),
  'c3b':(_STAY,'() => true,'),
  'c4':('const keys = (steps: Steps) => new Set(sure(steps).map(key));','const keys = (steps: Steps) => new Set(steps.map(key));'),
  'c5':('return { asEver: kept(made.asEver), asBash };','return { asEver: made.asEver, asBash };'),
  'c6':('const asBash = [...kept(made.asBash), ...lates];','const asBash = [...made.asBash, ...lates];'),
  'c10':(_LEFT,'const leftOut = asEver.leftOut;'),
  'c11':(_LEFT,'const leftOut = made.slice(1).some((one) => one.leftOut);'),
  'c13':('if (all.size === 0) return { found: null, more, leftOut, later };','if (all.size === 0) return { found: null, more, leftOut: false, later };'),
  'c14':('return { found: whole, more, leftOut, later };','return { found: whole, more, leftOut: false, later };'),
  'r7':('const { found } = aside(came, whole);\n\t\tif (!found) return [];','const { found } = aside(budget, whole);\n\t\tif (!found) return [];'),
  'r18':('const sooner = [...guessAsBash, ...late];','const sooner = [...late];'),
  'r19':('const soonest = [...(ended ? [ended] : []), ...guessSooner];','const soonest = [...(ended ? [ended] : [])];'),
  'r22':('\t\t\t? beside({ ...unread, quotes: false })\n','\t\t\t? beside({ ...unread })\n'),
 },
 'fup':{
  's11':('\t\treturn { asEver: found, asBash: [...asBash, ...sooner], late };','\t\treturn { asEver: found, asBash, late };'),
  's12':(_ALL,'const all = [...more, ...asBash];'),
  's13':(_ALL,'const all = [...sooner, ...more, ...asBash];'),
  's23':('const far = this.reading.less && walk !== false ? walk : held;','const far = end;'),
 },
}
def fixed(which, B):
    return [(n,f,*FIX[which].get(n.split()[0],(a,b))) for n,f,a,b in B]
