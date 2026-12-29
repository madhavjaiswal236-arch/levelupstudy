
/* Reads past typing slips before a sentence is understood: "firday", "tommorow", "630pm", "hlaf past 6".
   Two rules keep it honest: things that only look like a day or time (Route 66, 7-Eleven, Friday's) are set
   aside untouched, and any mended word that is not used as a day or time goes back the way it was typed. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.WP = root.WP || {}).mend = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var HOLD = 0xE000;
  function set(words) { var o = {}; words.split(' ').forEach(function (w) { o[w] = 1; }); return o; }

  /* how many slips apart two words are: a wrong, missing, extra or swapped letter counts one */
  function slip(a, b) {
    var n = a.length, m = b.length, d = [], i, j;
    for (i = 0; i <= n; i++) { d[i] = [i]; for (j = 1; j <= m; j++) d[i][j] = i ? 0 : j; }
    for (i = 1; i <= n; i++) for (j = 1; j <= m; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[n][m];
  }
  function sorted(w) { return w.split('').sort().join(''); }
  function shared(a, b) { var p = 0, s = 0, n = Math.min(a.length, b.length); while (p < n && a.charAt(p) === b.charAt(p)) p++; while (s < n - p && a.charAt(a.length - 1 - s) === b.charAt(b.length - 1 - s)) s++; return p + s; }

  /* ---- words ---- */
  var DAYS = 'sunday monday tuesday wednesday thursday friday saturday'.split(' ');
  var MONTHS = 'january february march april may june july august september october november december'.split(' ');
  var WORDS = DAYS.concat('today tomorrow tonight yesterday morning afternoon evening weekday weekdays weekend weekends everyday midnight'.split(' '));
  var TWO = set('tuesday wednesday thursday saturday tomorrow yesterday afternoon weekdays weekends everyday midnight');
  /* real words and names one or two letters away from a day word */
  var REAL = set('sundae sundaes sundar sundara sunny sundry sundown sandy sunda sunray sunrays sundin monda mondal money moneys mondo mandy monty monte mona monaco mooday mandate frida fridas fridge fridges fried fries fraud freya friary fridley ' +
    'toddy toady toad toads tody today todays toda tokay mooring moorings mourning moaning moving mowing mining morningside eventing evenings mornings evenly weakened weakens weekly weekdays weekends tonights midday someday payday mayday birthday holiday workday doomsday ' +
    'thirsty saturn saturate saturated wedding weddings wesley augusta auguste augustus septum octopus tuesdays thursdays wednesdays fridays saturdays sundays mondays afternoons sturdy deceiver deceivers jaguar jaguars nonmember nonmembers mooning workdays janizary morsing weeklys afternooned aftercool octamer');
  var ALIAS = {};
  function alias(to, list) { list.split(' ').forEach(function (w) { ALIAS[w] = to; }); }
  alias('tomorrow', 'tmrw tmr tmw tmrrw tmrow tmorow tmmrw tmmrow tmoro tmro tomoz tommarow tomrw 2moro 2morow 2morrow 2mrw 2mro 2moz tomorroe tommorroww tomm');
  alias('tonight', 'tonite tnite tonit tonght 2nite 2night tnight toniht 2nght');
  alias('today', '2day tdy todat tody tooday');
  alias('monday', 'munday mondy mndy'); alias('tuesday', 'tuesd tuseday'); alias('wednesday', 'wensdy wensday wendsday wedsday wednsdy wensdey wenzday weds');
  alias('thursday', 'thrs thirsday thusday'); alias('friday', 'fryday frydy friyay'); alias('saturday', 'satday satrday satdy satruday'); alias('sunday', 'sundy sundey');
  alias('weekend', 'wknd wkend weeknd wkeend'); alias('weekday', 'wkday'); alias('weekdays', 'wkdays wkdys weekdys'); alias('everyday', 'evryday everday evreyday evrday eveyday evreday evrydy');
  alias('morning', 'mrng mornin mornign moring'); alias('evening', 'evng evenin evning'); alias('midnight', 'midnite'); alias('afternoon', 'arvo aftn afternon aftrnoon');
  alias('daily', 'dayly dialy daliy daiyl dailly'); alias('weekly', 'wkly weekley weely wekly weeky'); alias('monthly', 'montly monthy mothly monthyl'); alias('yearly', 'yrly yealy yeraly');
  var MONTH_ALIAS = { jna: 'jan', jann: 'jan', fbe: 'feb', febr: 'feb', mrach: 'march', marhc: 'march', marrch: 'march', mrch: 'march', apirl: 'april', arpil: 'april', aprl: 'april', aprill: 'april', juen: 'june', jnue: 'june', junne: 'june', jly: 'july', julyy: 'july', jluy: 'july', juyl: 'july', agust: 'august', spet: 'sept', setp: 'sept', septm: 'sept', otc: 'oct', nvo: 'nov', dce: 'dec', decem: 'dec' };
  var KNOWN = set(WORDS.concat(MONTHS, 'sun mon tue tues wed weds thu thur thurs fri sat jan feb mar apr jun jul aug sep sept oct nov dec daily weekly monthly yearly noon midday night'.split(' ')).join(' '));

  function fixWord(w) {
    var best = null, bestN = 9, bestS = -1, i, c, n, max, s;
    if (KNOWN[w] || REAL[w]) return null;
    if (ALIAS[w]) return ALIAS[w];
    if (w.length < 4 || w.length > 13 || /\d/.test(w)) return null;
    for (i = 0; i < WORDS.length; i++) {
      c = WORDS[i]; max = TWO[c] ? 2 : 1;
      if (Math.abs(c.length - w.length) > 2) continue;
      n = slip(w, c);
      if (n > 2) continue;
      /* two slips in a short word only when the letters are the right ones in the wrong order */
      if (n > max && !(c.length >= 6 && sorted(w) === sorted(c))) continue;
      if (w.charAt(0) !== c.charAt(0)) {
        /* the first letter may be missing or swapped with the second, never replaced */
        if (n !== 1 || c.length < 6 || !(c.slice(1) === w || (w.charAt(0) === c.charAt(1) && w.charAt(1) === c.charAt(0)))) continue;
      }
      if (n === 2 && w.length < 6) continue;
      s = shared(w, c);
      if (n < bestN || (n === bestN && s > bestS)) { best = c; bestN = n; bestS = s; }
    }
    return best;
  }
  function fixMonth(w, nearNumber) {
    var i, c, n, best = null, bestN = 9;
    if (KNOWN[w] || REAL[w]) return null;
    if (nearNumber && MONTH_ALIAS[w]) return MONTH_ALIAS[w];
    if (w.length < 5) return null;
    for (i = 0; i < 12; i++) {
      c = MONTHS[i]; if (c.length < 6 || Math.abs(c.length - w.length) > 2 || c.charAt(0) !== w.charAt(0)) continue;
      n = slip(w, c);
      if (n <= (c.length > 6 ? 2 : 1) && n < bestN) { best = c; bestN = n; }
    }
    return best;
  }

  /* ---- shapes used by the time rules ---- */
  var DAYW = '(?:sundays?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sun|mon|tues?|weds?|thu(?:rs?)?|fri|sat)';
  var MON = '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)';
  var AFTER = new RegExp('^\\s*(?:$|[,.;!?)\\n]|(?:every|each|daily|weekly|on|today|tomorrow|tonight|this|next|for|from|starting|until|till|and|then|with|w|except|at|in|weekdays?|weekends?|' + DAYW + '|' + MON + ')\\b)', 'i');
  var COUNT_BEFORE = /(?:^|[^a-z])(?:chapters?|ch|pages?|pp?|lessons?|units?|levels?|sections?|steps?|items?|rows?|grades?|ages?|questions?|problems?|exercises?|episodes?|sets?|reps?|rooms?|gates?|numbers?|no|parts?|modules?|weeks?|days?|rounds?|tasks?|sizes?|bus|buses|routes?|flights?|trains?|highway|hwy|models?|apt|suite|codes?|pin|ext|extension|channel|area|forms?|lines?|studio|terminal|platform|track|lockers?|buildings?|bldg|floors?|lots?|aisle|tables?|seats?|box|version|v|psalms?|verses?|top|the|in|of|scores?|iphone|windows|blink|under|over|about \$|[#$€£])\.?\s*$/i;
  var COUNT_AFTER = /^\s*(?:pages?|miles?|km|k\b|m\b|reps?|sets?|times\b|people|guests|guys|glasses|cups|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|%|percent|lbs?|kg|chapters?|items?|things|tasks|emails?|calls?|boxes|bucks|dollars|usd|eur|gbp|euros?|degrees|oz|ml|l\b|liters?|litres?|calories|cals|steps|squats|pushups|push-ups|laps|eggs|kids|words|points|votes|gb|mb|x\b|each|per)/i;
  /* a bare "630" or "6.30" is only read as a time next to one of these */
  var EVENT = /\b(?:gym|call|meet|meeting|mtg|dentist|doctor|dr|doc|lunch|dinner|breakfast|brunch|coffee|drinks|supper|standup|stand-up|sync|zoom|interview|appointment|appt|haircut|yoga|pilates|crossfit|class|lesson|practice|rehearsal|training|workout|church|mass|party|movie|concert|date|school|work|shift|pick ?up|drop ?off|vet|checkup|physio|therapy|massage|facial|nails|game|match|tennis|golf|soccer|football|basketball|hike|webinar|demo|tour|viewing|reservation|check-?in|kids|bedtime|nap|wake up|alarm|barber|salon|facetime)\b/i;
  var PLAIN_HOUR = /\b(?:gym|lunch|dinner|breakfast|brunch|coffee|drinks|supper|dentist|doctor|haircut|yoga|pilates|church|standup|vet|physio|therapy|massage|barber|zoom|wake ?up|alarm|bed|bedtime)\s+$/i;
  /* the same words with a slip in them: "brekfast 7", "diner 6" */
  var MEALS = 'breakfast lunch dinner brunch coffee drinks supper dentist doctor haircut pilates church standup physio therapy massage barber bedtime'.split(' ');
  function mealSlip(before) { var w = (/([a-z]+)\s+$/i.exec(before) || [])[1]; if (!w || w.length < 4) return false; w = w.toLowerCase(); return MEALS.some(function (k) { return k.charAt(0) === w.charAt(0) && slip(w, k) <= (k.length > 7 ? 2 : 1); }); }
  var SUMS = /\b(?:multiply|divide|increase|decrease|cut|reduce|grow|raise|lower|improve|pay|save|send|transfer|donate|deposit|withdraw|invest|spend|costs?|worth|invoice|owe|owes|tip)\b/i;
  var DISTANCE = /\b(?:swim|run|walk|bike|row|jog|ride|bench|squat|deadlift|lift|press|read|write|burn)\b/i;
  var TRAVEL = /\b(?:trains?|bus|buses|flights?|ferry|tram|coach|leave|depart|arrive|pick|drop|collect|meet)\b/i;
  var DAYNEAR = new RegExp('\\b(?:' + DAYW + '|today|tomorrow|tonight|weekdays?|every\\s?day)\\b', 'i');
  var BYMONTH = new RegExp('^\\s+' + MON + '\\b(?!\\.?\\s*\\d{1,2}(?!\\d|:|\\s?(?:am|pm)\\b))', 'i');
  /* the start of something new: nothing before it, or only a day */
  var FRESH = new RegExp('(?:^|[,;\\n]|\\b(?:then|and|today|tomorrow|tonight|morning|afternoon|evening|' + DAYW + ')\\b:?)\\s*$', 'i');
  var HN = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  var HW = '(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';
  var AT = '(\\bat\\s*|@\\s*|\\baround\\s+)';
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hour(x) { return HN[String(x).toLowerCase()] || +x; }
  function merOf(x) { return !x ? '' : /p/i.test(x) ? ' pm' : ' am'; }

  /* ---- things that only look like a day or a time ---- */
  var KEEP = [
    /\bhttps?:\/\/\S+|\bwww\.\S+|\b[\w.+-]+@[\w-]+\.[\w.]+/gi,
    /"[^"\n]{1,80}"/g,
    /\b7[\s-]?eleven\b/gi, /\b24\s?\/\s?7\b/g, /\b9\/11(?=\s+(?:documentary|memorial|museum|movie|film|book|tribute|report)\b)/gi,
    /\b(?:black|good|cyber|fat|ash|taco|palm|easter|super bowl|casual|freaky|blue|giving) (?:sunday|monday|tuesday|wednesday|thursday|friday)s?\b/gi,
    /\bfriday night lights\b|\bwednesday addams\b|\bmarch madness\b|\bmay day\b|\bapril fools?(?:'?s? day)?\b|\bthe (?:today|tonight) show\b|\btgi\s?fridays?\b|\bthe weeknd\b/gi,
    /\b(?:route|catch|area|forever|blink|apollo|formula|iphone|windows|ps|xbox|level|highway|hwy|interstate|boeing|airbus|psalm|size|top|big|pier|studio|gate)[\s-]\d{1,4}\b(?!\s?(?:am|pm)\b|:)/gi,
    /\b(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|today|tomorrow|tonight|january|february|march|april|june|july|august|september|october|november|december)['\u2019]s\b/gi,
    /\b1[\s-]?(?:800|888|877|866|855|844|833|900)[\s-]?[\da-z-]{4,}\b/gi, /(?:\(\d{3}\)\s?|\b\d{3}[\s.-])\d{3}[\s.-]\d{4}\b|\b\d{3}-\d{4}\b/g,
    /\bin\s+(?:a\s+)?\d{1,3}[\s-](?:days?|weeks?|months?|minutes?|mins?|hours?)\s+(?:challenge|program|programme|plan|course|trial|streak|sprint|detox|boot ?camp|cleanse|diet|package|pass|guarantee|warranty|retreat|tour|workshop|abs|race)\b/gi,
    /\b\d{1,3}[\s-](?:days?|weeks?|months?|minutes?|mins?|hours?)\s+(?:challenge|streak|sprint|detox|boot ?camp|cleanse|trial|notice|guarantee|warranty)\b/gi
  ];
  var STORE_711 = /\b((?:get|grab|buy|stop|run|go|pick up|snacks?|coffee|slurpee|beer|walk)\b[^,;\n]*\b(?:at|from|to|by)\s+)(7-11)\b/gi;

  function mend(input) {
    var s = String(input == null ? '' : input), held = [], fixes = [];
    function hold(x) { held.push(x); return String.fromCharCode(HOLD + held.length - 1); }
    s = s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2012-\u2015]/g, '-');
    KEEP.forEach(function (re) { s = s.replace(re, hold); });
    s = s.replace(STORE_711, function (m, a, b) { return a + hold(b); });

    /* change one spot and remember what was typed there. kind: 'day' or 'time'. sure: only tidied, nothing guessed */
    function sub(re, kind, fn, sure) {
      s = s.replace(re, function () {
        var a = Array.prototype.slice.call(arguments), all = a[a.length - 1], at = a[a.length - 2], m = a[0], out = fn.apply(null, a.concat([all.slice(0, at), all.slice(at + m.length)]));
        if (out == null || out === m) return m;
        var to = out.trim(), from = m.trim();
        if (to !== from) fixes.push({ from: from, to: to, kind: kind, sure: !!sure });
        return out;
      });
    }
    function rest(after) { return after.split(/[,;\n]|\bthen\b/i)[0]; }
    function cut(before) { var i = Math.max(before.lastIndexOf(','), before.lastIndexOf('\n'), before.lastIndexOf(';')); return before.slice(i + 1); }

    /* words stuck to numbers: "jan14", "14jan", "gym6pm", "6pmfriday", "at6" */
    sub(new RegExp('\\b(' + MON + ')(\\d{1,2})(st|nd|rd|th)?\\b', 'gi'), 'day', function (m, a, b, c) { return a + ' ' + b + (c || ''); }, true);
    sub(new RegExp('\\b(\\d{1,2})(' + MON + ')\\b', 'gi'), 'day', function (m, a, b) { return a + ' ' + b; }, true);
    sub(/\bat(\d{1,4})(?=(?::\d\d)?\s?(?:am|pm|a|p)?\b)/gi, 'time', function (m, a) { return 'at ' + a; }, true);
    sub(/\b([a-z]{2,})(\d{1,2}(?::\d\d|[0-5]\d)?\s?(?:am|pm))\b/gi, 'time', function (m, a, b) { return a + ' ' + b; }, true);
    sub(new RegExp('(\\d(?:am|pm))(' + DAYW + '|today|tomorrow|tonight)\\b', 'gi'), 'time', function (m, a, b) { return a + ' ' + b; }, true);

    /* misspelled day words */
    sub(/\b\d?[a-z]+(?:'[a-z]+)?/gi, 'day', function (m) {
      var before = arguments[arguments.length - 2], after = arguments[arguments.length - 1], w = m.toLowerCase(), to;
      if (/'/.test(w) || /[\w'-]$/.test(before) && !/\s$/.test(before) && /[a-z0-9]$/i.test(before)) return null;
      if (/^2/.test(w) && /^\s*(?:trip|pass|event|course|conference|hike|festival|sale)\b/i.test(after)) return null;
      if (/^\d/.test(w) && !ALIAS[w]) return null;
      if (w === 'tomm' && !/^\s*(?:$|[,.;]|at\b|@|\d|morning|afternoon|evening|night)/i.test(after)) return null;
      /* a name or a place written with a capital in the middle of a sentence is left alone unless it is one letter off */
      to = fixWord(w);
      if (!to && /s$/.test(w) && w.length > 5) { to = fixWord(w.slice(0, -1)); if (to && DAYS.indexOf(to) >= 0) to += 's'; else to = null; }
      if (!to) {
        var near = /\d(?:st|nd|rd|th)?\s+(?:of\s+)?$/i.test(before) || /^\.?\s*\d{1,2}(?!\d|:|\s?(?:am|pm)\b)/i.test(after);
        to = fixMonth(w, near);
      }
      if (to && /^[A-Z][a-z]/.test(m) && /[a-z0-9,]\s+$/.test(before) && slip(w, to) > 1 && !ALIAS[w]) return null;
      return to;
    });
    s = s.replace(/\bevery\s+everyday\b/gi, 'everyday');
    var NEXTW = '(?=\\s+(?:' + DAYW + '|day|week|month|year|weekend|weekday|morning|afternoon|evening|night|other|othr|ohter|otehr|oter|othe|ohtr|\\d|' + HW + ')\\b)';
    sub(new RegExp('\\b(?:evry|evrey|eveyr|evey|eevry|evety|evrry|everry|ever|eery|evrty|evr|evary|eveery)' + NEXTW, 'gi'), 'day', function () { return 'every'; });
    sub(/\bevery\s+(?:othr|ohter|otehr|oter|othe|ohtr)(?=\s+[a-z])/gi, 'day', function () { return 'every other'; });
    sub(new RegExp('\\b(?:nxt|nex|netx|nextt|neext|nxet|nect|enxt|nxxt)(?=\\s+(?:' + DAYW + '|week|month|year|weekend)\\b)', 'gi'), 'day', function () { return 'next'; });
    sub(new RegExp('\\b(?:tihs|ths|htis|thsi|thiss)(?=\\s+(?:' + DAYW + '|week|month|year|weekend|morning|afternoon|evening)\\b)', 'gi'), 'day', function () { return 'this'; });
    sub(new RegExp('\\b(at|tomorrow|today|every|' + DAYW + ')\\s+(nite|nght|nihgt|nigt|morn|aft|eve)\\b', 'gi'), 'day', function (m, a, b) { return /^at$/i.test(a) && !/^n/i.test(b) ? null : a + (/^n/i.test(b) ? ' night' : /^m/i.test(b) ? ' morning' : /^a/i.test(b) ? ' afternoon' : ' evening'); }, true);
    sub(/\b(?:on\s+)?teh(?=\s+\d)/gi, 'day', function () { return 'on the'; }, true);
    sub(new RegExp('\\b(frist|fisrt|firts|secnd|secodn|secound|thrid|tird|fouth|forth)(?=\\s+(?:of|day|' + DAYW + ')\\b)', 'gi'), 'day', function (m) { return /^fi|^fr/i.test(m) ? 'first' : /^s/i.test(m) ? 'second' : /^t/i.test(m) ? 'third' : 'fourth'; });
    sub(/\b(?:on\s+)?the\s+(first|second|third|fourth|fifth|tenth|fifteenth|last)\s+(?:day\s+)?of\s+(?=(?:every|each|next|the)\s+month\b)/gi, 'day', function (m, a) { a = a.toLowerCase(); return a === 'last' ? null : 'on the ' + { first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th', tenth: '10th', fifteenth: '15th' }[a] + ' of '; }, true);
    /* "mon/wed/fri", "mwf", "tue/thu" */
    sub(new RegExp('\\b' + DAYW + '(?:\\s?[\\/+&]\\s?' + DAYW + ')+\\b', 'gi'), 'day', function (m) { var w = m.split(/\s?[\/+&]\s?/); return w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1]; }, true);
    sub(/\b(?:mwf|m\/w\/f|m\sw\sf)\b/gi, 'day', function () { return 'mon, wed and fri'; });
    sub(/\b(?:tth|t\/th|tu\/th|t\sth)\b/gi, 'day', function () { return 'tue and thu'; });
    sub(/\b(?:by\s+|at\s+)?(?:the\s+)?(?:eom|end of teh month)\b/gi, 'day', function () { return 'by end of month'; }, true);
    sub(/\b(?:by\s+|at\s+)?(?:the\s+)?(?:eow|end of (?:the\s+)?week)\b/gi, 'day', function () { return 'by friday'; });
    sub(/\b(on|by|due|before)\s+(\d{1,2})-(\d{1,2})(?![\d-]|:)/gi, 'day', function (m, a, b, c) { return +b <= 12 && +c > 12 && +c <= 31 ? (/due/i.test(a) ? 'due by ' : a + ' ') + b + '/' + c : null; });
    var UNITS = 'dyas?|dasy|weks?|weeek|wekes?|weke|weaks?|moths?|monhts?|mnths?|montsh|mintues?|minuts?|minets?|minues?|munites?|mintes?|minuets?|horus?|huors?|hurs?|hous|houres|hrus|yaers?|yeras?';
    function unitOf(u) { u = u.toLowerCase(); var many = /s$|sy$|sh$/.test(u) ? 's' : ''; return (/^d/.test(u) ? 'day' : /^w/.test(u) ? 'week' : /^h/.test(u) ? 'hour' : /^y/.test(u) ? 'year' : /^mo|^mnth/.test(u) ? 'month' : 'minute') + many; }
    sub(new RegExp('\\b((?:in|after|every|for|next|this|other)\\s+(?:(?:\\d+|an?|' + HW + ')\\s+)?)(' + UNITS + ')\\b', 'gi'), 'day', function (m, a, u) { return a + unitOf(u); });
    sub(/\b(\d+\s*)(mintues?|minuts|minets|minues|munites|mintes|horus|huors)\b/gi, 'time', function (m, a, u) { return a + unitOf(u); });

    /* ---- times ---- */
    sub(/\b(?:arround|aroud|arund|aroun|arond|abotu|abuot|bout)(?=\s+(?:\d|noon))/gi, 'time', function () { return 'around'; });
    sub(/(\d\s?(?:am|pm))\s*\+\s*(?=\d)/gi, 'time', function (m, a) { return a + ' and '; }, true);
    sub(/(^|[^\d:.@-])(\d{1,2}(?::\d\d)?)(?=\s+(?:in the (?:morning|afternoon|evening)|at night)\b)/gi, 'time', function (m, lead, h, i, all, before) { return +h.split(':')[0] <= 12 && !/(?:\bat|\baround|\bby|\bto|-)\s*$/i.test(before + lead) && !COUNT_BEFORE.test(before + lead) ? lead + 'at ' + h : null; }, true);
    sub(/~\s?(?=\d{1,2}(?::\d\d)?\s?(?:am|pm)?\b)/g, 'time', function () { return AFTER.test(arguments[arguments.length - 1].replace(/^\d{1,4}(?::\d\d)?\s?(?:am|pm)?/i, '')) ? 'around ' : null; }, true);
    /* letters typed for numbers: "6:3o", "1opm", "l0:15" */
    sub(/\b([0-9ol]{1,2})([:;.])([0-5ol])([0-9ol])(?=\s?(?:am|pm|a|p)?\b)/gi, 'time', function (m, h, c, a, b) {
      if (!/[ol]/i.test(h + a + b) || (h + a + b).replace(/\D/g, '').length < 2) return null;
      function d(x) { return x.replace(/o/gi, '0').replace(/l/gi, '1'); }
      return +d(h) < 24 ? d(h) + ':' + d(a) + d(b) : null;
    });
    sub(/\b1o(?=\s?(?:am|pm)\b)/gi, 'time', function () { return '10'; });
    sub(/(\bat\s+|@\s*)1o\b/gi, 'time', function (m, a) { return a + '10'; });
    /* the wrong mark between hour and minutes: "6;30", "6::30", "6 :30", "6,30pm" */
    sub(/\b(\d{1,2});([0-5]\d)(?!\d)/g, 'time', function (m, a, b) { return +a < 24 ? a + ':' + b : null; });
    sub(/\b(\d{1,2})(?:\s?[:;.]{2,}\s?|\s:\s?|:\s)([0-5]\d)(?!\d)/g, 'time', function (m, a, b, i, all, before, after) { return +a < 24 && !COUNT_BEFORE.test(before) && !COUNT_AFTER.test(after) ? a + ':' + b : null; });
    sub(/\b(\d{1,2})[,'\u00b4-]([1-5]\d)\s?(am|pm)\b/gi, 'time', function (m, a, b, p) { return +a >= 1 && +a <= 12 && +b > 12 ? a + ':' + b + ' ' + p : null; });
    sub(/\b(\d{1,2})h([0-5]\d)\b/gi, 'time', function (m, a, b, i, all, before) { return +a < 24 && (+a > 12 || /(?:\bat|@)\s*$/i.test(before)) ? a + ':' + b : null; }, true);
    /* "o clock" */
    sub(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*o'?\s?cl[aeio]*[ckoq]+\b/gi, 'time', function (m, a) { return +hour(a) <= 12 ? hour(a) + " o'clock" : null; }, true);
    /* am and pm typed badly: "6 pmm", "6:30 om" */
    sub(/(\bat\s*|@\s*|\baround\s+|\bby\s+)?\b(\d{1,2})(?::([0-5]\d)|([0-5]\d))?(\s?)(pmm|ppm|pmn|pn|om|mp|lm|pmp|p\sm|0m|amm|aam|amn|an|sm|ma|qm|a\sm|p\.m|a\.m)\b\.?/gi, 'time', function (m, pre, h, m1, m2, sp, x, i, all, before, after) {
      var t = x.toLowerCase(), clear = !!(pre || m1), strong = /^(?:pmm|pmn|om|pmp|amm|aam|amn|p\sm|a\sm|p\.m|a\.m)$/.test(t);
      if (+h < 1 || +h > 12 || !AFTER.test(after)) return null;
      if (!clear && !(strong && (/^(?:pmm|pmn|pmp|amm|aam|amn|om)$/.test(t) || !COUNT_BEFORE.test(before)))) return null;
      return (pre || '') + h + (m1 || m2 ? ':' + (m1 || m2) : '') + (/^(?:p|om|mp|lm|0m)/.test(t) ? ' pm' : ' am');
    });
    /* half past, quarter to, ten past */
    var HR = '(\\d{1,2}|' + HW + ')', MER = '(\\s?(?:am|pm))?';
    function clockOf(h, mins, p) { h = hour(h); if (!(h >= 1 && h <= 23)) return null; var t = h * 60 + mins, hh = Math.floor(t / 60); if (h <= 12 && hh === 0) hh = 12; return 'at ' + hh + ':' + pad(((t % 60) + 60) % 60) + merOf(p); }
    /* "quarter to 9 school run": in front of something new it is a time even with words right after it */
    function ready(a) { var after = a[a.length - 1]; return AFTER.test(after) || (FRESH.test(a[a.length - 2]) && !COUNT_AFTER.test(after)); }
    var PAST = '(?:past|psat|pst|paast|pas|passt|after)', TO = '(?:to|til|till|befor|before)', PRE = '(?:\\b(?:at|around|by)\\s+(?:a\\s+)?)?';
    sub(new RegExp(PRE + '\\b(?:half|hlaf|haf|hafl|hal|halff)[\\s-]*' + PAST + '\\s+' + HR + '\\b' + MER, 'gi'), 'time', function (m, h, p) { return clockOf(h, 30, p); }, true);
    sub(new RegExp('\\bat\\s+half\\s+' + HR + '\\b' + MER, 'gi'), 'time', function (m, h, p) { return AFTER.test(arguments[arguments.length - 1]) ? clockOf(h, 30, p) : null; });
    sub(new RegExp('\\b(?:half|hlaf|haf)\\s+' + HR + '\\b' + MER, 'gi'), 'time', function (m, h, p) {
      var after = arguments[arguments.length - 1], before = arguments[arguments.length - 2], piece = cut(before);
      if (hour(h) > 12 || COUNT_AFTER.test(after) || /\b(?:in|by|cut|the|a|and|other|first|second)\s+$/i.test(before) && !FRESH.test(before)) return null;
      return (FRESH.test(before) && /^\s*(?:$|[a-z])/i.test(after)) || (AFTER.test(after) && (EVENT.test(piece) || TRAVEL.test(piece) || DAYNEAR.test(piece))) ? clockOf(h, 30, p) : null;
    });
    var QTR = '\\b(?:a\\s+)?(?:quarter|quater|qaurter|quartr|qurter|quarer|quarte|qtr|1\\/4)\\s+';
    sub(new RegExp(PRE + QTR + PAST + '\\s+' + HR + '\\b' + MER, 'gi'), 'time', function (m, h, p) { return clockOf(h, 15, p); }, true);
    sub(new RegExp(PRE + QTR + TO + '\\s+' + HR + '\\b' + MER, 'gi'), 'time', function (m, h, p) { return ready(arguments) ? clockOf(hour(h) === 1 ? 13 : h, -15, p) : null; }, true);
    var FEW = { five: 5, ten: 10, twenty: 20, 'twenty five': 25, 'twenty-five': 25 };
    sub(new RegExp(PRE + '\\b(5|10|20|25|five|ten|twenty(?:[\\s-]five)?)\\s+(?:minutes?\\s+|mins?\\s+)?(?:past|after)\\s+' + HR + '\\b' + MER, 'gi'), 'time', function (m, n, h, p) { return ready(arguments) ? clockOf(h, FEW[n.toLowerCase()] || +n, p) : null; }, true);
    sub(new RegExp(PRE + '\\b(ten|twenty(?:[\\s-]five)?|five)\\s+(?:minutes?\\s+|mins?\\s+)?to\\s+' + HR + '\\b' + MER, 'gi'), 'time', function (m, n, h, p) { var a = arguments; return AFTER.test(a[a.length - 1]) || (ready(a) && (EVENT.test(rest(a[a.length - 1])) || TRAVEL.test(rest(a[a.length - 1])))) ? clockOf(hour(h) === 1 ? 13 : h, -(FEW[n.toLowerCase()] || +n), p) : null; });
    /* hours as words: "at six", "at six thirty", "seven pm" */
    sub(new RegExp('(\\bat\\s+|\\baround\\s+|\\bby\\s+|@\\s*)(' + HW + ')(?:[\\s-]+(thirty|fifteen|forty[\\s-]?five|ish))?(\\s?(?:am|pm))?\\b', 'gi'), 'time', function (m, pre, h, more, p) {
      if (!AFTER.test(arguments[arguments.length - 1])) return null;
      return 'at ' + hour(h) + (!more || /ish/i.test(more) ? '' : /^th/i.test(more) ? ':30' : /^fi/i.test(more) ? ':15' : ':45') + merOf(p);
    }, true);
    sub(new RegExp('\\b(' + HW + ')(?:[\\s-]+(thirty|fifteen|forty[\\s-]?five))?\\s?(am|pm)\\b', 'gi'), 'time', function (m, h, more, p) { return hour(h) + (!more ? '' : /^th/i.test(more) ? ':30' : /^fi/i.test(more) ? ':15' : ':45') + ' ' + p; }, true);
    /* "noonish", "3ish", "630ish" */
    sub(/\b(noon|midday|midnight)[\s-]?ish\b/gi, 'time', function (m, a) { return a; }, true);
    sub(/(\bat\s+|@\s*|\baround\s+|\bby\s+)?\b(\d{1,2})(?::([0-5]\d)|([0-5]\d))?(\s?(?:am|pm))?[\s-]?ish(\s?(?:am|pm))?\b/gi, 'time', function (m, pre, h, a, b, p1, p2, i, all, before, after) {
      if (+h > 23 || COUNT_AFTER.test(after) || COUNT_BEFORE.test(before) || (+h > 12 && !pre && !a) || !AFTER.test(after)) return null;
      return 'at ' + h + (a || b ? ':' + (a || b) : '') + merOf(p1 || p2);
    });
    /* ranges with the dots missing: "6 to 730", "630-730", "6-730pm" */
    sub(/(^|[^\d:.$#\/-])(\d{1,2})(?:[:.]?([0-5]\d))?(\s?(?:am|pm|a|p))?(\s*(?:-|\bto\b|\btil\b|\btill\b|\buntil\b|\buntill\b)\s*)(\d{1,2})(?:[:.]?([0-5]\d))?(\s?(?:am|pm|a|p))?(?![\d:a-z\/-]|\.\d)/gi, 'time', function (m, lead, h1, a, p1, sep, h2, b, p2, i, all, before, after) {
      var whole = before + lead, glued = (a && m.indexOf(h1 + ':' + a) < 0) || (b && m.indexOf(h2 + ':' + b) < 0), piece = cut(whole), mer = p1 || p2;
      if (!glued || +h1 > 23 || +h2 > 23 || +h2 < 1) return null;
      if (COUNT_BEFORE.test(whole) || COUNT_AFTER.test(after)) return null;
      if (!mer && ((a && +a % 5) || (b && +b % 5) || !(EVENT.test(piece) || /(?:\bfrom|\bat|@)\s*$/i.test(whole) || new RegExp('\\b(?:' + DAYW + '|today|tomorrow|tonight)\\b', 'i').test(piece + after)) || !AFTER.test(after))) return null;
      return lead + h1 + (a ? ':' + a : '') + merOf(p1) + (/-/.test(sep) ? '-' : ' to ') + h2 + (b ? ':' + b : '') + merOf(p2);
    });
    s = s.replace(/(\d(?:\s?(?:am|pm))?\s+)(?:til|untill|untl)(?=\s+(?:\d|noon|midnight))/gi, '$1until');
    /* "630pm", "1030am", "630p" */
    sub(/(^|[^\d:.,$#\/-])(\d{1,2})([0-5]\d)(\s?(?:am|pm)|[ap])(?![a-z\d])/gi, 'time', function (m, lead, h, a, p) { return +h >= 1 && +h <= 12 ? lead + h + ':' + a + merOf(p) : null; }, true);
    /* "6 30pm", "at 6 30" */
    sub(/\b(\d{1,2})\s([0-5]\d)\s?(am|pm)\b/gi, 'time', function (m, h, a, p, i, all, before) { return +h >= 1 && +h <= 12 && !COUNT_BEFORE.test(before) && !new RegExp(MON + '\\.?\\s*$|[\\d:.\\/]\\s?$', 'i').test(before) ? h + ':' + a + ' ' + p : null; });
    sub(new RegExp(AT + '(\\d{1,2})\\s([0-5]\\d)(?![\\d:])', 'gi'), 'time', function (m, pre, h, a) { var after = arguments[arguments.length - 1]; return +h < 24 && AFTER.test(after) ? pre + h + ':' + a : null; });
    sub(/\b(\d{1,2})\s([0-5][05])(?![\d:])/g, 'time', function (m, h, a, i, all, before, after) { var piece = cut(before); return +h >= 1 && +h <= 12 && EVENT.test(piece) && !DISTANCE.test(piece) && !SUMS.test(piece) && !COUNT_BEFORE.test(before) && !new RegExp(MON + '\\.?\\s*$', 'i').test(before) && AFTER.test(after) ? h + ':' + a : null; });
    /* a date with dots: "14.01", "14.01.2027". With no year it needs something that says it is not an hour. */
    sub(/(^|[^\d.$\u20ac\u00a3#v])(\d{1,2})\.(\d{1,2})(?:\.(20\d\d|\d\d)?)?(?![\d.%]\d|\d)/gi, 'day', function (m, lead, d, mo, y, i, all, before, after) {
      var whole = before + lead, piece = cut(whole), line = piece + ' ' + rest(after), called = /\b(?:on|due|from|starting|until|till)\s*$/i.test(whole), other;
      if (+d < 1 || +d > 31 || +mo < 1 || +mo > 12 || COUNT_AFTER.test(after) || SUMS.test(piece) || /(?:\bat|@|\baround)\s*$/i.test(whole)) return null;
      other = /\b\d{1,2}(?::\d\d)?\s?(?:am|pm)\b|\b\d{1,2}:\d\d\b|\bat\s+\d|\bnoon\b|\bmidnight\b/i.test(line);
      if (!y) {
        if (COUNT_BEFORE.test(whole) || DISTANCE.test(piece) && !called || TRAVEL.test(piece) && !other || DAYNEAR.test(line) && !other) return null;
        if (!(other && (mo.length === 2 || +d > 12) || called && (mo.length === 2 || +d > 23) || (EVENT.test(line) || /\b(?:birthday|bday|anniversary|wedding|exam|test|deadline|due|flight|trip)\b/i.test(line)) && (+d > 23 || /^0/.test(mo)))) return null;
      }
      return lead + (+d) + ' ' + MONTHS[+mo - 1] + (y ? ' ' + (y.length === 2 ? '20' + y : y) : '');
    });
    /* "6.30", "18.30", "train 17.52 tomorrow" */
    sub(/(^|[^\d.$\u20ac\u00a3#v])(\d{1,2})\.([0-5]\d)(?![\d.%])(\s?(?:am|pm)\b)?/gi, 'time', function (m, lead, h, a, p, i, all, before, after) {
      var whole = before + lead, piece = cut(whole), called = /(?:\bat|@|\baround|\bfrom)\s*$/i.test(whole), line = piece + ' ' + rest(after), out = lead + h + ':' + a, plain = /^(?:00|15|30|45)$/.test(a), going = /\b(?:trains?|bus|buses|flights?|ferry|tram|coach)\s*$/i.test(whole);
      if (+h > 23 || COUNT_AFTER.test(after) || COUNT_BEFORE.test(whole) && !going || SUMS.test(piece)) return null;
      if (p) return out + merOf(p);
      if (called) return AFTER.test(after) || FRESH.test(whole.replace(/(?:at|@|around|from)\s*$/i, '')) ? out : null;
      if (!AFTER.test(after) && !FRESH.test(whole) || /^\s*(?:buy|get|order)\b/i.test(piece)) return null;
      if (DISTANCE.test(piece) && !(DAYNEAR.test(line) && /^(?:00|30)$/.test(a))) return null;
      return (plain && (EVENT.test(line) || DAYNEAR.test(line))) || ((EVENT.test(line) || TRAVEL.test(line)) && DAYNEAR.test(line)) || going ? out : null;
    });
    /* "at 630", "at 1800", "0630" */
    sub(new RegExp(AT + '(\\d{1,2})([0-5]\\d)(?![\\d:])(?:\\s?(?:hrs|hours))?', 'gi'), 'time', function (m, pre, h, a) {
      var after = arguments[arguments.length - 1];
      return +h < 24 && +h > 0 && AFTER.test(after) && !(/around/i.test(pre) && /^(?:19|20)$/.test(h)) ? pre + h + ':' + a : null;
    }, true);
    sub(/\bby\s+(\d{1,2})([0-5]\d)(?![\d:])/gi, 'time', function (m, h, a, i, all, before, after) { return +h > 0 && +h <= 23 && !/^(?:19|20)$/.test(h) && +a % 5 === 0 && AFTER.test(after) && !SUMS.test(cut(before)) ? 'at ' + h + ':' + a : null; });
    sub(/\b(0\d|1\d|2[0-3])([0-5]\d)\s?(?:hrs|hours|h)\b/gi, 'time', function (m, h, a) { return EVENT.test(cut(arguments[arguments.length - 2])) ? h + ':' + a : null; }, true);
    sub(/\b(0[1-9])([0-5]\d)(?![\d:])/g, 'time', function (m, h, a, i, all, before, after) { return AFTER.test(after) && !COUNT_BEFORE.test(before) && !SUMS.test(cut(before)) ? h + ':' + a : null; });
    /* a bare "630" after something that has a time of day */
    sub(/\b(\d{1,2})(00|15|30|45)(?![\d:%\/.-])/g, 'time', function (m, h, a, i, all, before, after) {
      var piece = cut(before);
      if (+h < 1 || +h > 23 || /[$\u20ac\u00a3#.\/:-]\s?$/.test(before) || !/[a-z]\s+$/i.test(before) || /^(?:19|20)$/.test(h)) return null;
      if (!EVENT.test(piece) || DISTANCE.test(piece) || SUMS.test(piece) || COUNT_BEFORE.test(before) || !AFTER.test(after)) return null;
      return h + ':' + a;
    });
    /* "at 6:3" */
    sub(new RegExp(AT + '(\\d{1,2}):([0-5])(?!\\d)', 'gi'), 'time', function (m, pre, h, a) { return +h < 24 && AFTER.test(arguments[arguments.length - 1]) ? pre + h + ':' + a + '0' : null; });
    /* "a 6pm", "ta 6pm" */
    sub(/\b(?:a|ta|att|ay|aat)\s+(?=(\d{1,2}(?::\d\d)?\s?(?:am|pm)|\d{1,2}:\d\d)\b)/gi, 'time', function (m, t) { var after = arguments[arguments.length - 1]; return AFTER.test(after.slice(t.length)) ? 'at ' : null; });
    sub(/\b(?:ta|att|ay|aat)\s+(?=(\d{1,2})\b)/gi, 'time', function (m, t) { return AFTER.test(arguments[arguments.length - 1].slice(t.length)) ? 'at ' : null; });
    /* "about 3", "by 6", "gym 6" */
    sub(/\babout\s+(\d{1,2})(?![\d:.\/%-])/gi, 'time', function (m, h) { return +h <= 23 && AFTER.test(arguments[arguments.length - 1]) ? 'at ' + h : null; });
    sub(/\bby\s+(\d{1,2})(?![\d:.\/%-]|st\b|nd\b|rd\b|th\b)/gi, 'time', function (m, h, i, all, before, after) { return +h >= 1 && +h <= 12 && AFTER.test(after) && !SUMS.test(cut(before)) ? 'at ' + h : null; });
    sub(/\b(\d{1,2})(?![\d:.\/%-]|st\b|nd\b|rd\b|th\b|\s?(?:am|pm)\b)/gi, 'time', function (m, h, i, all, before, after) { return +h >= 1 && +h <= 12 && (PLAIN_HOUR.test(before) || mealSlip(before)) && AFTER.test(after) && !BYMONTH.test(after) && !/^\s*(?:and|with|in)\b/i.test(after) ? 'at ' + h : null; });
    return { text: s, fixes: fixes, held: held };
  }

  /* put the set-aside things back */
  function release(t, held) { return held.length ? t.replace(/[\uE000-\uF8FF]/g, function (c) { return held[c.charCodeAt(0) - HOLD] || ''; }) : t; }
  function esc(x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function has(t, part) { return new RegExp('(^|[^a-z0-9])' + esc(part) + '($|[^a-z0-9])', 'i').test(t); }
  /* a mended word still in the title was not a day or time after all, so it goes back as it was typed */
  function restore(title, fixes, held) {
    for (var i = fixes.length - 1; i >= 0; i--) if (has(title, fixes[i].to)) title = title.replace(new RegExp('(^|[^a-z0-9])' + esc(fixes[i].to) + '(?=$|[^a-z0-9])', 'i'), function (m, a) { return a + fixes[i].from; });
    return release(title, held);
  }
  /* what the reader had to guess in one piece of the sentence */
  function guesses(piece, title, fixes) {
    var g = null;
    fixes.forEach(function (f) { if (f.sure || !has(piece, f.to) || has(title, f.to)) return; g = g || {}; g[f.kind] = g[f.kind] || f.from; });
    return g;
  }
  return { mend: mend, restore: restore, release: release, guesses: guesses, slip: slip, SUMS: SUMS, DISTANCE: DISTANCE, EVENT: EVENT, COUNT_BEFORE: COUNT_BEFORE, COUNT_AFTER: COUNT_AFTER };
});

