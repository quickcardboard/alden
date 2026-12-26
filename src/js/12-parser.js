    // --- UPGRADED CATEGORIZER + TYPO-TOLERANT NATURAL-LANGUAGE PARSER ---
    const STT_OPENER_RE = /^(?:(?:hey|okay|ok)\s+alden[,:\s]+|(?:um|uh)[,\s]+|note\s+to\s+self[,:\s]+)+/i;
    const FUTURE_INTENT_RE = /\b(?:will|going\s+to|gonna|plan(?:ning)?\s+to|need\s+to|have\s+to|gotta|remind\s+me|remember\s+to|don'?t\s+forget|tomorrow|next\s+(?:week|month|year|weekend|sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|wed|thu|fri|sat))\b/i;

    const PAST_TENSE_VERBS = /^(?:(?:i|we|they|he|she|i've|we've|i'd|we'd)\s+)?(?:(?:just|already|finally|earlier|accidentally|really)\s+)?(walked|fed|watered|washed|cleaned|tidied|vacuumed|mopped|swept|mowed|trimmed|cooked|baked|packed|unpacked|picked\s+up|dropped\s+off|returned|renewed|canceled|cancelled|confirmed|replied|responded|prepped|prepared|planned|organized|sorted|filed|backed\s+up|updated|upgraded|installed|set\s+up|charged|refilled|restocked|grabbed|got|brought|took|put\s+away|moved|hung|folded|ironed|painted|signed|printed|scanned|mailed|shipped|delivered|donated|recycled|replaced|swapped|registered|applied|submitted|uploaded|downloaded|exported|synced|archived|deleted|cleared|reset|checked|verified|tested|debugged|deployed|released|merged|studied|practiced|read|watched|listened|stretched|meditated|booked|reserved|scheduled|rescheduled|invited|asked|told|reminded|pinged|dm'?d|texted|emailed|called|visited|met|paid|transferred|deposited|withdrew|budgeted|invoiced|ordered|bought|shopped|sold|repaired|fixed|wrapped|locked|unlocked|turned\s+off|turned\s+on|unplugged|plugged\s+in|started|stopped|finished|completed|drafted|edited|proofread|designed|built|made|created|wrote|sent|reviewed|researched|found|compared|decided|chose|exercised|worked\s+out|worked|stayed|missed|forgot|lost|biked|hiked|skied|climbed|attended|helped|received|caught|left|arrived|picked|ran|jogged|swam|went|did|had|saw|ate|drank|drove|flew|slept|woke(?:\s+up)?|captured|logged|spent|saved|felt|noticed|learned|discussed|talked|spoke|was|were|been)\b/i;

    function detectPastTense(raw) {
      const cleaned = String(raw || '').trim().replace(STT_OPENER_RE, '');
      if (!cleaned) return false;
      if (!FUTURE_INTENT_RE.test(cleaned) && PAST_TENSE_VERBS.test(cleaned)) return true;
      return tellsWhatHappened(cleaned);
    }

    // "On Dec 21, plumber came to fix the valve": a date may come first, and anyone
    // or anything can be the subject. Stricter than the check above, because many
    // plans hold a word that looks past ("Flight booked for Dec 28", "Get car fixed").
    const PAST_DAY = '(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?';
    const PAST_MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
    const PAST_DATE = `(?:${PAST_MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${PAST_MONTH}(?:,?\\s+\\d{4})?|\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|${PAST_DAY}|the\\s+\\d{1,2}(?:st|nd|rd|th)|(?:christmas|new\\s+year'?s)(?:\\s+(?:eve|day))?|thanksgiving|halloween)`;
    const DATE_HEAD_RE = new RegExp(`^(?:(?:(?:on|last|this)\\s+)?${PAST_DATE}(?:\\s+(?:morning|afternoon|evening|night))?|(?:at\\s+|around\\s+)?\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)|today|yesterday|this\\s+(?:morning|afternoon|evening)|last\\s+(?:night|week|month|year))(?=[\\s,:;-])[\\s,:;-]*`, 'i');
    const HAS_DATE_RE = new RegExp(`\\b${PAST_DATE}\\b|\\b(?:today|tomorrow|yesterday)\\b|\\d\\s*(?:am|pm)\\b`, 'i');
    // Only ever a past tense, whatever follows.
    const PAST_SURE_RE = /^(?:came|went|was|were|did|didn['’]?t|wasn['’]?t|weren['’]?t|couldn['’]?t|wouldn['’]?t|hadn['’]?t|had|took|gave|told|said|ate|drank|drove|flew|began|broke|fell|felt|forgot|knew|grew|wrote|spoke|woke|stole|swam|sang|rang|ran|threw|wore|chose|slept|spent|became|tore|froze|got|thought|snowed|rained)$/i;
    // Past tense or a description ("fixed the valve", "fixed price"): the next word tells.
    const PAST_MAYBE_RE = /^(?:saw|left|lost|made|met|paid|sent|sold|bought|brought|built|caught|found|held|kept|heard|won|taught|led|bit|blew|drew|stood|sat|hung|[a-z]{2,}ed)$/i;
    const NOT_PAST_RE = /^(?:[fjtn]ed|fred|ahmed|mohamm?ed|muhamm?ad|syed|bed|red|shed|sled|need|feed|seed|weed|speed|breed|deed|reed|greed|indeed|exceed|proceed|succeed|bleed|hundred|sacred|naked|wicked|embed|moped|expected|supposed|scheduled|rescheduled|booked|reserved|planned|postponed|arranged|required|needed)$/i;
    const AFTER_PAST_RE = new RegExp(`^(?:$|[.,!?;:]|(?:the|an?|my|our|his|her|their|your|its|some|all|both|it|him|them|me|us|that|this|to|for|with|in|into|at|on|from|off|out|up|down|over|around|through|about|and|but|when|while|after|again|late|early|today|yesterday|last|home|well|new|old|another|more|two|three|\\d+|${PAST_DAY}|${PAST_MONTH})\\b)`, 'i');
    const MOVED_TO_DATE_RE = new RegExp(`\\b(?:moved|pushed|postponed|delayed|changed|scheduled|rescheduled|booked|planned|set|reserved|arranged|invited)\\s+(?:back\\s+)?(?:to|for|until|till|on)\\s+(?:next\\s+)?${PAST_DATE}\\b`, 'i');

    function tellsWhatHappened(cleaned) {
      let text = cleaned;
      const first = text.split(/[.!?]\s+(?=[A-Z])|\n/)[0];
      if (first.length < text.length) {
        if (HAS_DATE_RE.test(text) && !HAS_DATE_RE.test(first)) return false; // the date is about something else
        text = first;
      }
      if (MOVED_TO_DATE_RE.test(text)) return false;
      const plan = text.match(FUTURE_INTENT_RE);
      if (plan) { // "came on Dec 21 and will be back": still past, unless the plan has the date
        const rest = text.slice(plan.index);
        if (/^(?:tomorrow|next)/i.test(rest) || HAS_DATE_RE.test(rest)) return false;
        text = text.slice(0, plan.index).trim();
      }
      for (let i = 0; i < 3 && DATE_HEAD_RE.test(text); i++) text = text.replace(DATE_HEAD_RE, '');
      text = text.replace(/^then\s+/i, '');
      if (!/^(?:read|put|set|cut|quit|shut|let|hit|cost|spread)\b/i.test(text) && text !== cleaned && PAST_TENSE_VERBS.test(text)) return true;
      // "Water heater leaked", "Order arrived": a thing here, not an instruction.
      const thing = /^(?:water|book|call|file|order|plan|paint|test|check|walk|run|swim|watch|update|review|design|charge|print|return|text|email|mail|visit|practice|research|exercise|budget|draft|iron|release|repair|study)\b/i.test(text);
      if ((ACTION_VERBS.test(text) && !thing) || /^(?:have|having|make\s+sure|let|go|if|when|by)\b/i.test(text)) return false;
      // "Plumber came, pay him Monday": the date belongs to the task.
      const clauses = text.split(/[,;]\s*|\s+(?:so|but|and)\s+/);
      if (clauses.slice(1).some(c => ACTION_VERBS.test(c) && HAS_DATE_RE.test(c))) return false;
      const words = text.split(/\s+/);
      for (let i = 0; i < Math.min(words.length, thing ? 4 : 7); i++) {
        const w = words[i].replace(/[.,!?;:]+$/, ''), before = words.slice(0, i).join(' ');
        if (/^(?:if|who|whom|whose|which|whether|that|until|till|once)$/i.test(w)) return false; // "the plumber who came"
        if (thing && i && /^(?:the|an?|my|our|his|her|their|your|about|to|back)$/i.test(w)) return false; // "Call the ..."
        if (PAST_SURE_RE.test(w)) return true;
        if (i && /^(?:stopped|started|finished|kept)$/i.test(w) && /ing\b/i.test(words[i + 1] || '')) return true;
        if (i && PAST_MAYBE_RE.test(w) && !NOT_PAST_RE.test(w) && !/\b(?:be|being|is|are|gets?|getting)\b/i.test(before)
          && AFTER_PAST_RE.test(w === words[i] ? words.slice(i + 1).join(' ') : '')) return true;
      }
      return false;
    }

    // No year and no tense: "Dec 21 movie night", typed on the 25th, is four days
    // ago rather than a year away. Not for tasks, nor for days that come every year.
    const EVERY_YEAR_RE = /\b(?:birthday|b-?day|anniversary|every|yearly|annual(?:ly)?|next|upcoming)\b/i;
    function isJustPast(date, now, words, mode) {
      const days = (now.getTime() - date.getTime()) / 86400000;
      const text = words.replace(STT_OPENER_RE, '').replace(DATE_HEAD_RE, '');
      return mode !== 'todo' && days > 0 && days <= 30 && !EVERY_YEAR_RE.test(text) && !/\b(?:by|until|till|before)\s/i.test(text)
        && !ACTION_VERBS.test(text) && !TODO_ANYWHERE_RE.test(text) && !FUTURE_INTENT_RE.test(text) && !TODO_LIST_RE.test(text)
        && !/\b(?:is|are|will\s+be)\s+\w+ing\b|\bcoming\b/i.test(text);
    }

    const ACTION_VERBS = /^(?:(?:hey|okay|ok)\s+alden[,:\s]+|(?:um|uh)[,\s]+|note\s+to\s+self[,:\s]+)*(remind\s+me\s+to|remember\s+to|don'?t\s+forget\s+to|need\s+to|have\s+to|gotta|todo:?|task:?|\[\]|-\s*\[\s*\]|walk|feed|water|wash|clean|tidy|vacuum|mop|sweep|mow|trim|cook|bake|defrost|pack|unpack|pick\s+up|drop\s+off|return|renew|cancel|confirm|follow\s+up|reply|respond|prep|prepare|plan|organize|sort|file|back\s*up|update|upgrade|install|set\s*up|charge|refill|restock|grab|get|bring|take\s+out|take|put\s+away|move|hang|fold|iron|paint|sign|print|scan|mail|ship|deliver|donate|recycle|replace|swap|register|apply|submit|upload|download|export|sync|archive|delete|clear|reset|check|verify|test|debug|deploy|release|merge|study|practice|read|watch|listen|stretch|meditate|book|reserve|schedule|reschedule|invite|ask|tell|remind|ping|dm|text|email|call|visit|meet|pay|transfer|deposit|withdraw|budget|invoice|order|buy|shop|sell|repair|fix|wrap|lock|unlock|turn\s+off|turn\s+on|unplug|plug\s+in|start|stop|finish|complete|draft|edit|proofread|design|build|make|create|write|send|review|research|look\s+up|find|compare|decide|choose|exercise|work\s+out|run|jog|swim)\b/i;

    // --- AUTO CATEGORY: log vs to-do vs notes ---
    // Each kind collects points from what the text looks like; the highest
    // wins, and ties (or nothing at all) fall back to log. Scores are returned
    // by classifyEntryScores() so tests can check why something was chosen.
    const TODO_ANYWHERE_RE = /\b(?:need\s+to|needs\s+to|have\s+to|has\s+to|must|should|gotta|got\s+to|remember\s+to|remind\s+me|don'?t\s+forget|to\s*-?\s*do|due|deadline|asap|before\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|tonight|the\s+weekend|\d))\b/i;
    const TODO_LIST_RE = /^\s*(?:\[\s?\]|-\s*\[\s?\]|☐)/;
    const PAST_CUE_RE = /\b(?:this\s+morning|last\s+night|yesterday|earlier(?:\s+today)?|just\s+now|a\s+(?:few\s+)?(?:minutes?|hours?)\s+ago|\d+\s*(?:min(?:ute)?s?|h(?:ou)?rs?)\s+ago|ago)\b/i;
    const PAST_ANYWHERE_RE = /\b(?:i|we|he|she|they)\s+(?:just\s+|finally\s+|already\s+)?(?:was|were|had|did|went|got|made|saw|felt|ate|took|met|ran|slept|woke|finished|started|spent|bought|called|talked|watched|read|tried|found|learned|realized|noticed|decided|enjoyed|loved|hated|missed)\b|\b\w{3,}ed\b(?=\s+(?:with|for|at|to|the|a|my|our|some|all|it|him|her|them)\b)/i;
    const LOG_STATE_RE = /^(?:(?:i'?m|i\s+am|feeling|felt|so|very|really|pretty|kinda|super)\b|(?:tired|happy|sad|stressed|anxious|calm|great|good|bad|sick|exhausted|energi[sz]ed|grateful|productive)\b)|\b(?:slept|steps|km|miles?|kg|lbs?|mg|bpm|calories|cups?\s+of|glasses?\s+of)\b/i;
    const NOTE_HEAD_RE = /^(?:note|notes|idea|ideas|thought|thoughts|quote|recipe|list|journal|reflection|summary|meeting\s+notes|takeaways?|lesson|tip|how\s+to|why\b|what\s+if|realized|realised|thinking|wondering|insight|reminder\s+for\s+later)\b[:\s-]?/i;
    const NOTE_BODY_RE = /(?:^|\n)\s*(?:[-*•]|\d+[.)])\s+\S/;

    function classifyEntryScores(raw, ctx = {}) {
      const text = String(raw || '').trim().replace(STT_OPENER_RE, '');
      const sc = { log: 0, todo: 0, notes: 0 };
      if (!text) return sc;
      const words = text.split(/\s+/).length;
      const sentences = (text.match(/[.!?](?:\s|$)/g) || []).length;
      const lines = text.split('\n').filter(l => l.trim()).length;

      // To-do
      if (ctx.isFuture) sc.todo += 4;
      if (TODO_LIST_RE.test(text)) sc.todo += 5;
      if (ACTION_VERBS.test(text)) sc.todo += 3;
      if (TODO_ANYWHERE_RE.test(text)) sc.todo += 3;
      if (FUTURE_INTENT_RE.test(text) && !ctx.dateDetected) sc.todo += 1;
      if (/\?$/.test(text) && /^(?:should|do|can|could)\s+i\b/i.test(text)) sc.todo += 1;

      // Log
      // "read", "put", "set" ... look the same in both tenses: at the start, with
      // no subject and no past-time cue, they are an instruction ("Read ch. 4").
      const sameForm = /^(?:read|put|set|cut|quit|shut|let|hit|cost|spread)\b/i.test(text) && !PAST_CUE_RE.test(text);
      if (detectPastTense(text) && !sameForm) {
        // A sentence with its own subject counts a little less, so notes stay notes.
        sc.log += PAST_TENSE_VERBS.test(text) ? 4 : ctx.dateDetected || ctx.hasTime ? 3 : 1;
      }
      if (PAST_ANYWHERE_RE.test(text) && !FUTURE_INTENT_RE.test(text)) sc.log += 2;
      if (PAST_CUE_RE.test(text) && !FUTURE_INTENT_RE.test(text)) sc.log += 3;
      if (LOG_STATE_RE.test(text)) sc.log += 2;
      if (/^\w+ing\b/i.test(text) && words <= 12 && !ACTION_VERBS.test(text)) sc.log += 1; // "Reading Dune"

      // Notes
      if (NOTE_HEAD_RE.test(text)) sc.notes += 4;
      if (NOTE_BODY_RE.test(text) && lines >= 2) sc.notes += 3;
      if (lines >= 3) sc.notes += 2; else if (lines === 2) sc.notes += 1;
      if (text.length >= 220) sc.notes += 4; else if (text.length >= 130) sc.notes += 2;
      if (sentences >= 3) sc.notes += 2;
      if (/https?:\/\//i.test(text)) sc.notes += 2;
      if (/^[^:\n]{2,40}:(?!\d)\s*\S/.test(text) && !ctx.dateDetected && !/^(?:todo|task)\s*:/i.test(text)) sc.notes += 1; // "Title: body"
      // A long text that opens with a verb is usually a note about doing things, not one task.
      if (text.length >= 160 && sc.todo && !TODO_LIST_RE.test(text)) sc.todo -= 2;
      return sc;
    }

    // --- EVENTS: something that will happen, kept as a log with a date to come ---
    // Only when what is left without its date opens with the event itself ("Dentist",
    // "Hockey game with Sam"). Anything that asks for doing something, and anything
    // unsure, stays a to-do: a forgotten to-do is worse than a needless checkbox.
    const EVENT_WORDS = "appointments?|appt|dentist|doctor|physio|therapy|check-?up|haircut|massage|surgery|scan|vet|meeting|standup|interview|conference|webinar|workshop|class|lecture|lesson|exam|midterm|seminar|training|orientation|graduation|party|birthday|bday|wedding|anniversary|funeral|shower|reunion|baptism|bbq|barbecue|picnic|potluck|breakfast|brunch|lunch|dinner|supper|drinks|coffee|date\\s+night|game\\s+night|movie\\s+night|movie|concert|show|recital|play|musical|festival|parade|fair|exhibition|game|match|tournament|race|marathon|practice|rehearsal|tryouts?|yoga|pilates|gym|hike|camping|flight|train|ferry|cruise|trip|vacation|holiday|sleepover|playdate|field\\s+trip|service|mass|gala|fundraiser|open\\s+house|book\\s+club";
    const EVENT_RE = new RegExp(`^(?:[\\p{L}\\p{N}'’&.-]+\\s+){0,3}(?:${EVENT_WORDS})(?=$|\\s*[-–—,.!:(@&#]|\\s+(?:with|w|at|in|on|to|from|for|and|by|near|@|#)(?:\\s|$|\\/|#))`, 'iu');
    const ERRAND_RE = /\b(?:call|email|text|buy|get|book|confirm|cancel|pay|send|prep|prepare|order|bring|remind|remember|reschedule|schedule|rsvp|pack|plan|find|pick|print|submit|sign|register|return|review|write|finish|make|wrap|clean|ask|tell|check|need|needs|must|should|todo|due|deadline)\b/i;
    function looksLikeEvent(words, clean) {
      return !TODO_LIST_RE.test(words) && !TODO_ANYWHERE_RE.test(words) && !ERRAND_RE.test(words)
        && !ACTION_VERBS.test(clean) && clean.length <= 120 && !clean.includes('\n') && EVENT_RE.test(clean);
    }

    function classifyEntryType(raw, ctx = {}) {
      const sc = classifyEntryScores(raw, ctx);
      const best = Math.max(sc.log, sc.todo, sc.notes);
      if (best <= 0) return 'log';
      if (sc.todo === best && sc.todo > sc.log && sc.todo >= sc.notes) return 'todo';
      if (sc.notes === best && sc.notes > sc.log && sc.notes > sc.todo) return 'notes';
      if (sc.log === best) return 'log';
      return sc.todo >= sc.notes ? 'todo' : 'notes';
    }

    const TYPO_REPLACEMENTS = [
      [/\ba\.m\./gi, 'am'],
      [/\bp\.m\./gi, 'pm'],
      [/\b(tomorow|tommorow|tomorro|tmrw|tmr)\b/gi, 'tomorrow'],
      [/\b(yestarday|yesterdy|yday)\b/gi, 'yesterday'],
      [/\b(evry|evey|evryday)\b/gi, (m) => m.toLowerCase() === 'evryday' ? 'everyday' : 'every'],
      [/\b(mothly|montly|mthly)\b/gi, 'monthly'],
      [/\b(wekly|wkly)\b/gi, 'weekly'],
      [/\b(dayly|daly)\b/gi, 'daily'],
      [/\b(yrly|anually)\b/gi, (m) => m.toLowerCase() === 'anually' ? 'annually' : 'yearly'],
      [/\b(wednsday|wensday|weds)\b/gi, 'wednesday'],
      [/\b(thrusday|thrus|thurs|thur)\b/gi, 'thursday'],
      [/\b(tuesdy|tues)\b/gi, 'tuesday'],
      [/\b(janurary|janury)\b/gi, 'january'],
      [/\b(febuary|februry)\b/gi, 'february'],
      [/\b(septmber|septmbr)\b/gi, 'september'],
      [/\b(novmber|novmbr)\b/gi, 'november'],
      [/\b(decmber|decmbr)\b/gi, 'december'],
      [/\b(chirstmas|chrismas|x-?mas)\b/gi, 'christmas'],
      [/\b(thxgiving|thanksgivng)\b/gi, 'thanksgiving'],
      [/\b(hallowen|haloween)\b/gi, 'halloween'],
      [/\b(hrs|hr)\b/gi, (m) => m.toLowerCase() === 'hr' ? 'hour' : 'hours'],
      [/\b(mins|min)\b/gi, (m) => m.toLowerCase() === 'min' ? 'minute' : 'minutes'],
      [/\b(wks|wk)\b/gi, (m) => m.toLowerCase() === 'wk' ? 'week' : 'weeks'],
      [/\b(mos|mo)\b/gi, (m) => m.toLowerCase() === 'mo' ? 'month' : 'months'],
      [/\bthru\b/gi, 'through'],
      [/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(hours?|minutes?|days?|weeks?|months?)\b/gi, (m, w, u) => {
        const nums = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
        return `${nums[w.toLowerCase()]} ${u}`;
      }]
    ];

    const SPOKEN_NUM_MAP = {
      one: '1', two: '2', three: '3', four: '4', five: '5', six: '6',
      seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12',
      fifteen: '15', twenty: '20', thirty: '30', 'forty-five': '45', 'forty five': '45',
      couple: '2', few: '3'
    };
    const SPOKEN_ORD_MAP = {
      first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th',
      sixth: '6th', seventh: '7th', eighth: '8th', ninth: '9th', tenth: '10th',
      eleventh: '11th', twelfth: '12th', thirteenth: '13th', fourteenth: '14th',
      fifteenth: '15th', sixteenth: '16th', seventeenth: '17th', eighteenth: '18th',
      nineteenth: '19th', twentieth: '20th', 'twenty-first': '21st', 'twenty first': '21st',
      'twenty-second': '22nd', 'twenty second': '22nd', 'twenty-third': '23rd', 'twenty third': '23rd',
      'twenty-fourth': '24th', 'twenty fourth': '24th', 'twenty-fifth': '25th', 'twenty fifth': '25th',
      'twenty-sixth': '26th', 'twenty sixth': '26th', 'twenty-seventh': '27th', 'twenty seventh': '27th',
      'twenty-eighth': '28th', 'twenty eighth': '28th', 'twenty-ninth': '29th', 'twenty ninth': '29th',
      thirtieth: '30th', 'thirty-first': '31st', 'thirty first': '31st'
    };
    const SPOKEN_NUM_RE = '(?:a\\s+couple(?:\\s+of)?|a\\s+few|forty[-\\s]five|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty)';
    const SPOKEN_ORD_RE = '(?:thirty[-\\s]first|twenty[-\\s](?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|thirtieth)';
    const NORM_MONTH_RE = '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)';

    // What may follow a bare hour ("at 5"). Not "at 5 apartments", "at 5 Main St".
    const AFTER_CLOCK = '\\s*(?:$|[.,!?;#]|(?:today|tonight|tomorrow|for|with|and|then|on|sharp|every|this|next|in\\s+the|to\\s+[a-z]|from|starting|until|before|after|because|so|but|mon|tue|wed|thu|fri|sat|sun)(?=[\\s.,!?]|$|[a-z]*day\\b))';
    // Before it, these make it a level or a place: "looked at 5", "stuck at 7".
    const NOT_CLOCK_BEFORE = /\b(?:look|looks|looked|looking|stare|stared|staring|stuck|stopped|stop|capped|rated|valued|priced|set|stays?|stayed|remains?|peaked|topped|aimed?|weight|temp|temperature|price|level|volume|score|speed|pace|was|is|are|were)\s+$/i;

    function normalizeTypos(str) {
      let out = str;
      for (const [re, rep] of TYPO_REPLACEMENTS) out = out.replace(re, rep);
      // STT meridiem spacing ("p. m.", "a.m", "p.m.")
      out = out.replace(/\b([ap])\.\s*m\.?(?=\s|$|[,.!?])/gi, (_, c) => c.toLowerCase() + 'm');
      // Spoken range connectors ("till", "til", "through") -> "until"
      out = out.replace(/\b(?:till|til|through)\b/gi, 'until');
      // Spoken numbers strictly before time/date units or "o'clock"
      out = out.replace(
        new RegExp(`\\b(${SPOKEN_NUM_RE})\\s+(minutes?|mins?|hours?|hrs?|days?|weeks?|months?|times?|events?|o'?clock)\\b`, 'gi'),
        (_, numTok, unit) => {
          const k = numTok.toLowerCase().trim();
          let n = SPOKEN_NUM_MAP[k];
          if (!n && /couple/.test(k)) n = '2';
          if (!n && /few/.test(k)) n = '3';
          return `${n || numTok} ${unit}`;
        }
      );
      // Spoken ordinals adjacent to month names or "on the <ord>" / "<ord> of every month"
      out = out.replace(
        new RegExp(`\\b(${NORM_MONTH_RE})\\s+(${SPOKEN_ORD_RE})\\b`, 'gi'),
        (_, mo, ord) => `${mo} ${SPOKEN_ORD_MAP[ord.toLowerCase()] || ord}`
      );
      out = out.replace(
        new RegExp(`\\b(on\\s+the\\s+)(${SPOKEN_ORD_RE})\\b`, 'gi'),
        (_, pre, ord) => `${pre}${SPOKEN_ORD_MAP[ord.toLowerCase()] || ord}`
      );
      out = out.replace(
        new RegExp(`\\b(${SPOKEN_ORD_RE})(\\s+of\\s+(?:every|each)\\s+month)\\b`, 'gi'),
        (_, ord, post) => `${SPOKEN_ORD_MAP[ord.toLowerCase()] || ord}${post}`
      );
      // Spoken clock hours ("half past six", "quarter to seven")
      out = out.replace(
        /\b(half\s+past|quarter\s+past|quarter\s+to|half)\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/gi,
        (_, pre, w) => `${pre} ${SPOKEN_NUM_MAP[w.toLowerCase()]}`
      );
      // "at five pm", "five thirty pm", "at five" (end of a phrase only: "at one point" stays)
      const HOUR_WORD = '(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';
      const MIN_WORD = "(?:\\s+(fifteen|twenty|thirty|forty[-\\s]five))?";
      const spokenClock = (h, m) => SPOKEN_NUM_MAP[h.toLowerCase()] + (m ? ':' + SPOKEN_NUM_MAP[m.toLowerCase().replace(/\s+/, ' ')] : '');
      out = out.replace(new RegExp(`\\b${HOUR_WORD}${MIN_WORD}\\s*(am|pm)\\b(?!\\s+i\\b)`, 'gi'), (_, h, m, ap) => `${spokenClock(h, m)}${ap}`);
      out = out.replace(new RegExp(`\\bat\\s+(?!one\\s+with\\b)${HOUR_WORD}${MIN_WORD}(?=${AFTER_CLOCK})`, 'gi'), (_, h, m) => `at ${spokenClock(h, m)}`);
      // "first thing tomorrow" -> "tomorrow morning"; a bare "first thing" -> "morning"
      out = out.replace(
        /\bfirst\s+thing(?:\s+in\s+the\s+morning)?\s+(tomorrow|today|(?:on\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun))\b/gi,
        (_, when) => `${when} morning`
      );
      out = out.replace(/\bfirst\s+thing(?:\s+in\s+the\s+morning|\s*$)/gi, 'morning');
      return out;
    }

    function escapeRegex(s) {
      return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function getNthWeekdayOfMonth(year, month, weekday, nth) {
      if (nth === -1) {
        const last = new Date(year, month + 1, 0, 9, 0, 0, 0);
        const diff = (last.getDay() - weekday + 7) % 7;
        last.setDate(last.getDate() - diff);
        return last;
      }
      const first = new Date(year, month, 1, 9, 0, 0, 0);
      const diff = (weekday - first.getDay() + 7) % 7;
      first.setDate(1 + diff + (nth - 1) * 7);
      return first;
    }

    function resolveHolidayDate(name, now, preferPast = false) {
      const key = name.toLowerCase().trim();
      const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      if (key === 'thanksgiving') {
        let d = getNthWeekdayOfMonth(now.getFullYear(), 10, 4, 4);
        if (preferPast && d.getTime() > todayMid) d = getNthWeekdayOfMonth(now.getFullYear() - 1, 10, 4, 4);
        else if (!preferPast && d.getTime() < now.getTime() - 86400000) d = getNthWeekdayOfMonth(now.getFullYear() + 1, 10, 4, 4);
        return d;
      }
      const map = {
        'new year': [0, 1], "new year's": [0, 1], 'new years': [0, 1],
        'valentine': [1, 14], "valentine's": [1, 14], 'valentines': [1, 14],
        'canada day': [6, 1], 'independence day': [6, 4],
        'halloween': [9, 31], 'christmas eve': [11, 24],
        'christmas': [11, 25], 'xmas': [11, 25], 'boxing day': [11, 26]
      };
      const entry = map[key];
      if (!entry) return null;
      const d = new Date(now.getFullYear(), entry[0], entry[1], 9, 0, 0, 0);
      if (preferPast && d.getTime() > todayMid) d.setFullYear(d.getFullYear() - 1);
      else if (!preferPast && d.getTime() < now.getTime() - 86400000) d.setFullYear(d.getFullYear() + 1);
      return d;
    }

    function parseWeekdayToken(tok) {
      const map = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
      return map[tok.toLowerCase().slice(0, 3)];
    }

    function parseMonthToken(tok) {
      const map = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
      return map[tok.toLowerCase().slice(0, 3)];
    }

    function parseSingleDatePhrase(phrase, now, preferPast = false) {
      const p = String(phrase || '').toLowerCase().trim().replace(/^(?:on|the)\s+/, '');
      const MONTH_RE = '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)';
      const DAY_RE = '(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|wed|thu|fri|sat)';
      const HOL_RE = "(?:christmas\\s+eve|christmas|boxing\\s+day|new\\s+year'?s?|valentine'?s?|thanksgiving|halloween|canada\\s+day|independence\\s+day)";
      const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

      if (p === 'today') return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);
      if (p === 'tomorrow') return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0, 0, 0);
      if (p === 'yesterday') return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 9, 0, 0, 0);

      const iso = p.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
      if (iso) return new Date(parseInt(iso[1], 10), parseInt(iso[2], 10) - 1, parseInt(iso[3], 10), 9, 0, 0, 0);

      const slash = p.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
      if (slash) {
        const mm = parseInt(slash[1], 10), dd = parseInt(slash[2], 10);
        if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
          let yy = slash[3] ? parseInt(slash[3], 10) : now.getFullYear();
          if (yy < 100) yy += 2000;
          const d = new Date(yy, mm - 1, dd, 9, 0, 0, 0);
          if (!slash[3]) {
            if (preferPast && d.getTime() > todayMid) d.setFullYear(d.getFullYear() - 1);
            else if (!preferPast && d.getTime() < now.getTime() - 86400000) d.setFullYear(d.getFullYear() + 1);
          }
          return d;
        }
      }

      const md = p.match(new RegExp(`^(${MONTH_RE})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?$`));
      if (md) {
        const explicitYear = md[3] ? parseInt(md[3], 10) : null;
        const d = new Date(explicitYear !== null ? explicitYear : now.getFullYear(), parseMonthToken(md[1]), parseInt(md[2], 10), 9, 0, 0, 0);
        if (explicitYear === null) {
          if (preferPast && d.getTime() > todayMid) d.setFullYear(d.getFullYear() - 1);
          else if (!preferPast && d.getTime() < now.getTime() - 86400000) d.setFullYear(d.getFullYear() + 1);
        }
        return d;
      }

      const dm = p.match(new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_RE})(?:,?\\s+(\\d{4}))?$`));
      if (dm) {
        const explicitYear = dm[3] ? parseInt(dm[3], 10) : null;
        const d = new Date(explicitYear !== null ? explicitYear : now.getFullYear(), parseMonthToken(dm[2]), parseInt(dm[1], 10), 9, 0, 0, 0);
        if (explicitYear === null) {
          if (preferPast && d.getTime() > todayMid) d.setFullYear(d.getFullYear() - 1);
          else if (!preferPast && d.getTime() < now.getTime() - 86400000) d.setFullYear(d.getFullYear() + 1);
        }
        return d;
      }

      const wd = p.match(new RegExp(`^(?:next\\s+|this\\s+)?(${DAY_RE})$`));
      if (wd) {
        const targetDay = parseWeekdayToken(wd[1]);
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);
        if (preferPast) {
          const back = ((now.getDay() - targetDay + 7) % 7) || 7;
          d.setDate(d.getDate() - back);
        } else {
          const diff = ((targetDay - now.getDay() + 7) % 7) || 7;
          d.setDate(d.getDate() + diff);
        }
        return d;
      }

      const hol = p.match(new RegExp(`^(${HOL_RE})$`));
      if (hol) return resolveHolidayDate(hol[1], now, preferPast);

      return null;
    }

    function parseMonthYearPhrase(str) {
      const p = String(str || '').toLowerCase().trim();
      const MONTH_RE = '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)';
      const m = p.match(new RegExp(`^(${MONTH_RE})(?:\\s+(\\d{4}))?$`));
      if (!m) return null;
      const month = parseMonthToken(m[1]);
      if (month === undefined) return null;
      const year = m[2] ? parseInt(m[2], 10) : new Date().getFullYear();
      return { year, month };
    }

    function nextDateForMonthDays(monthDays, now) {
      const candidates = [];
      for (let mOff = 0; mOff <= 2; mOff++) {
        const y = now.getFullYear(), m = now.getMonth() + mOff;
        const lastDay = new Date(y, m + 1, 0).getDate();
        for (const dayVal of monthDays) {
          const dom = dayVal === -1 ? lastDay : Math.min(lastDay, dayVal);
          const d = new Date(y, m, dom, 9, 0, 0, 0);
          if (d.getTime() >= new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime()) {
            candidates.push(d);
          }
        }
      }
      candidates.sort((a, b) => a - b);
      const afterNow = candidates.find(d => d.getTime() > now.getTime());
      return afterNow || candidates[0] || new Date(now.getFullYear(), now.getMonth() + 1, 1, 9, 0, 0, 0);
    }

    function parseShorthandSlashDays(str) {
      const m = str.match(/\bevery\s+((?:m|t|w|th|f|s|su)(?:\s*\/\s*(?:m|t|w|th|f|s|su))+)\b/i);
      if (!m) return null;
      const map = { su: 0, s: 6, m: 1, t: 2, w: 3, th: 4, f: 5 };
      const tokens = m[1].toLowerCase().split(/\s*\/\s*/).map(t => map[t]).filter(x => x !== undefined);
      if (!tokens.length) return null;
      return { days: [...new Set(tokens)].sort((a, b) => a - b), fullMatch: m[0] };
    }

    // --- PARSED WORDS THE USER TURNED OFF ---
    // Tapping an underlined word (tapParsedWord, 16-composer.js) adds it to
    // composer.dismissedParse. Those words are hidden from the parser behind
    // same-length runs of a private-use character, so every index still lines
    // up, and are put back in the title afterwards.
    const PARSE_MASK_BASE = 0xE000;
    const PARSE_MASK_MAX = 200;

    // Where each dismissed phrase occurs in text: [{ start, end, i }].
    function dismissedRangesIn(text, dismissed) {
      const out = [];
      (dismissed || []).slice(0, PARSE_MASK_MAX).forEach((phrase, i) => {
        const words = String(phrase).trim().split(/\s+/).map(escapeRegex).join('\\s+');
        if (!words) return;
        const re = new RegExp(`(?<![A-Za-z0-9])${words}(?![A-Za-z0-9])`, 'gi');
        let m;
        while ((m = re.exec(text)) !== null) {
          const start = m.index, end = m.index + m[0].length;
          if (!out.some(r => start < r.end && end > r.start)) out.push({ start, end, i });
        }
      });
      return out.sort((a, b) => a.start - b.start);
    }

    // --- WORDS THAT ONLY LOOK LIKE A SCHEDULE ---
    // "sat with Mum", "was sick for 3 days", "paid 12.50", "buy Christmas
    // presents": ordinary writing the date rules would grab. Hidden the same way
    // as dismissed words. When in doubt, leave the text alone: a missed date
    // costs one tap, a wrong one changes the entry without being asked.
    const PROSE_MASK = 0xFF;
    const PROSE_DAY = '(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)';
    const PROSE_TOD = '(?:morning|afternoon|evening|night|midnight)';
    const PROSE_HOLIDAY = "(?:christmas\\s+eve|christmas|xmas|boxing\\s+day|new\\s+year'?s?|valentine'?s?|thanksgiving|halloween|canada\\s+day|independence\\s+day)";
    const CLOCK_RE = /\b(?:\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.m|p\.m)|\d{1,2}:\d{2}|at\s+\d{1,4}|\d{1,2}\s*o'?clock|noon|midday)\b/i;
    const SAME_FORM_RE = /^(?:read|put|set|cut|quit|shut|let|hit|cost|spread)\b/i; // same word in both tenses
    const HABIT_SUBJECT_RE = /^(?:i|we|he|she|they|it|you)\b/i;

    function proseRangesIn(text) {
      const out = [];
      // Hides group 1 of every match (the whole match when there is no group).
      const hide = (re) => {
        for (const m of text.matchAll(re)) {
          const word = m[1] === undefined ? m[0] : m[1];
          const start = m.index + (m[1] === undefined ? 0 : m[0].lastIndexOf(word)), end = start + word.length;
          if (word && !out.some(o => start < o.end && end > o.start)) out.push({ start, end, i: PROSE_MASK });
        }
      };
      const future = FUTURE_INTENT_RE.test(text) || TODO_ANYWHERE_RE.test(text);
      const past = !future && !SAME_FORM_RE.test(text)
        && (detectPastTense(text) || /\b(?:was|were|been|had|felt|stayed|lasted|took)\b/i.test(text));
      const clock = CLOCK_RE.test(text);
      const repeats = /\b(?:every|each|daily|weekly|monthly|yearly|annually|weekdays?|weekends?)\b/i.test(text);

      // Words that are also day names
      hide(/(?:^|\b(?:i|we|he|she|they|and|just)\s+)(sat)\s+(?:with|on|in|down|at|by|next|through|around|for|outside|and|there|here|under|near)\b/gi);
      hide(/\b(?:the|some|enough|more|full|hot)\s+(sun|wed)\b/gi);
      // "Tuesday's meeting", "good night's sleep"
      hide(new RegExp(`\\b((?:today|tomorrow|yesterday|${PROSE_DAY}|${PROSE_TOD})['’]s)(?=\\s)`, 'gi'));
      // Part of the day as a noun: "the morning was rough", "night shift", "all night"
      hide(new RegExp(`(?<!\\b(?:in|during|by|on|until)\\s)\\b(?:the|a|an|good|all|that|whole|entire|late|early)\\s+(${PROSE_TOD})\\b`, 'gi'));
      hide(new RegExp(`(?<!\\b(?:this|tomorrow|yesterday|every|each|${PROSE_DAY})\\s)\\b(${PROSE_TOD})\\s+(?:shifts?|coffee|tea|snack|walk|run|routine|news|person|owl|out|sky|light|sweats?|terrors?|mist|traffic|was|is|were|went|felt|flew)\\b`, 'gi'));
      hide(/\b(tonight)\s+(?:was|were|felt|went)\b/gi);
      // How long or how often something was
      if (past) {
        // "for 30 minutes" stays readable: that is the entry's duration.
        hide(/\bin\s+(?:\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|half\s+an|a\s+few|a\s+couple\s+of)\s+(?:minutes?|mins?|hours?|hrs?|days?|weeks?|months?)\b(?!\s+(?:ago|from))/gi);
        hide(/\bfor\s+(?:the\s+(?:last|past)\s+)?(?:\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|half\s+an|a\s+few|a\s+couple\s+of)\s+(?:days?|weeks?|months?)\b/gi);
      }
      hide(/^\d+(?:\.\d+)?\s*(?:k|km|miles?|laps?)\b.*?\b(in\s+(?:\d+|an|half\s+an)\s+(?:minutes?|mins?|hours?))\b/gi);
      if (!repeats) hide(/(?<!\b(?:for|after)\s)\b(\d+\s+times)\b/gi);
      // Amounts and labels, not clock times
      hide(/(?:[$£€]\s*|\b(?:paid|pay|spent|spend|costs?|worth|price|total|weight|weighed|weighs|scored|earned|tipped|owes?|owed|lent)\s+(?:about\s+|around\s+)?)(\d+(?:[.,]\d{2}|\d{2})?)(?![\d:])(?!\s*(?:am|pm)\b)/gi);
      hide(/\b(\d+[.]\d{2}|\d{3,4})\s*(?:miles?|mi|km|k|kgs?|lbs?|pounds|dollars|bucks|euros|quid|percent|calories|cals?|steps|degrees|metres|meters|feet|ft|m|g|mg|ml|reps|pages|words|people|points|stars)\b/gi);
      hide(/\b(?:room|flight|bus|train|route|unit|apt|apartment|suite|gate|number|model|page|channel|in|since|circa)\s+(\d{3,4})\b/gi);
      hide(/\b(?:read|ate|drank|did|finished|about|only)\s+(half)\s+\d/gi);
      // "I feel tired every morning" is about life, "vitamins every morning" is a plan.
      if (HABIT_SUBJECT_RE.test(text) && !future && !clock) {
        hide(new RegExp(`\\b((?:every|each)\\s+(?:single\\s+)?(?:day|weekend|week|month|year|${PROSE_TOD}))\\b`, 'gi'));
      } else if (past) {
        hide(new RegExp(`\\b((?:every|each)\\s+(?:single\\s+)?(?:day|${PROSE_TOD}))\\b`, 'gi'));
      }
      // "weekly report", "daily walk": describes the thing, unless a time makes it a plan.
      // "Weekly review every Friday": the rest says when.
      if (!clock || /\b(?:every|each)\b/i.test(text)) {
        hide(new RegExp(`\\b(daily|weekly|bi-?weekly|monthly|quarterly|everyday)\\s+(?!(?:on|at|from|starting|beginning|until|till|for|except|excluding|in|by|around|before|after|and|with|every|to|the|end|stop|${PROSE_DAY}|${PROSE_TOD}|${NORM_MONTH_RE}|today|tomorrow|tonight|next|this)\\b)[a-z]`, 'gi'));
      }
      // Holidays count as a date only where a date would stand
      hide(new RegExp(`\\b(?:happy|merry)\\s+(${PROSE_HOLIDAY})\\b`, 'gi'));
      hide(new RegExp(`(?<!\\b(?:on|by|for|before|after|until|this|next|every)\\s)\\b(${PROSE_HOLIDAY})\\b(?=\\s+(?!(?:at|with|on|in|and|dinner|lunch|brunch|breakfast|party|service|mass|day|eve|morning|afternoon|evening|night|call|remind|\\d)\\b)[a-z])`, 'gi'));
      // Titles: "watched Freaky Friday" (capitals matter)
      hide(/\b(?:[Ww]atched|[Ww]atching|[Ll]istened to|[Ll]istening to|[Rr]eading)\s+((?:[A-Z][\w'’]*\s+)+(?:(?:Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day|Morning|Night|Evening|Afternoon)|(?:Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day\s+(?:Morning|Night|Evening|Afternoon))\b/g);
      return out;
    }

    // "Finally slept a little more today": in a log, "today" adds nothing, and
    // reading it as a date would throw away the time it was written.
    function parseEntry(rawText, composer) {
      const parsed = readEntry(rawText, composer);
      if (parsed.type !== 'log' || !parsed.dayInText || parsed.hasTime || parsed.repeat !== 'none'
        || toLocalDateKey(parsed.timestamp) !== toLocalDateKey(new Date())) return parsed;
      const words = [...rawText.matchAll(/\b(?:earlier\s+|later\s+)?today\b/gi)]
        .map(m => ({ start: m.index, end: m.index + m[0].length, i: PROSE_MASK }));
      return words.length ? readEntry(rawText, { ...composer, mode: 'log' }, words) : parsed;
    }

    function readEntry(rawText, composer, alsoHide = []) {
      const dismissed = dismissedRangesIn(rawText, composer.dismissedParse);
      const found = composer.mode === 'notes' ? [] : proseRangesIn(rawText);
      alsoHide.forEach(w => { if (!found.some(p => w.start < p.end && w.end > p.start)) found.push(w); });
      const prose = found
        .filter(p => !dismissed.some(d => p.start < d.end && p.end > d.start));
      const hidden = [...dismissed, ...prose].sort((a, b) => a.start - b.start);
      if (!hidden.length) return parseEntryText(rawText, composer);
      let masked = rawText;
      hidden.forEach(r => {
        masked = masked.slice(0, r.start) + String.fromCharCode(PARSE_MASK_BASE + r.i).repeat(r.end - r.start) + masked.slice(r.end);
      });
      const parsed = parseEntryText(masked, { ...composer, unmasked: rawText.trim() });
      let k = 0;
      parsed.cleanText = parsed.cleanText.replace(/([\uE000-\uE0FF])\1*/g, () => {
        const r = hidden[k++];
        return r ? rawText.slice(r.start, r.end) : '';
      });
      parsed.cleanText = parsed.cleanText.charAt(0).toUpperCase() + parsed.cleanText.slice(1);
      parsed.dismissedRanges = dismissed;
      return parsed;
    }

    const MEETING_RE = /^(?:meet(?:ing)?|lunch|dinner|brunch|breakfast|appointment|dentist|doctor|gym|class|practice|party|drinks|coffee|call|interview|flight|train|haircut|yoga|standup|wake\s+(?:me|up)|bedtime)\b/i;
    const LEAD_RE = /\b(?:and\s+)?(?:remind|alert|notify)\s+me\s+(?:(\d+)\s+(minutes?|hours?|days?|weeks?)|(half\s+an\s+hour|an?\s+(?:minute|hour|day|week)))\s+(?:before(?:hand)?|early|ahead(?:\s+of)?|in\s+advance)(?:\s+(?:of\s+)?(?:the|my)\b)?(?!\s+(?:christmas|xmas|thanksgiving|halloween|new\s+year|valentine|boxing|canada|independence))/i;

    function parseEntryText(rawText, composer) {
      const text = rawText.trim();
      const words = composer.unmasked || text; // for judging the sentence: hidden words included
      const normalized = normalizeTypos(text);
      let cleanText = normalized;
      const now = new Date();
      let targetDate = composer.manualDateISO ? new Date(composer.manualDateISO) : new Date(now);
      let dateDetected = !!composer.manualDateISO;
      let hasTime = !!composer.manualHasTime || (composer.reminderTimes && composer.reminderTimes.length > 0);
      // composer.repeatSet: the repeat was chosen in the When sheet. Then the text is still
      // read (so a typed "every monday" leaves the title) and the sheet's choice applies at the end.
      const fromComposer = !composer.repeatSet;
      let repeat = (fromComposer && composer.repeat) || 'none';
      let repeatDays = fromComposer ? [...(composer.repeatDays || [])] : [];
      let repeatMonthDays = fromComposer ? [...(composer.repeatMonthDays || [])] : [];
      let repeatInterval = (fromComposer && composer.repeatInterval) || 1;
      let repeatByDay = (fromComposer && composer.repeatByDay) || null;
      let repeatCount = (fromComposer && composer.repeatCount) || null;
      let repeatUntil = (fromComposer && composer.repeatUntil) || null;
      let repeatExcludeDays = fromComposer ? [...(composer.repeatExcludeDays || [])] : [];
      let durationMinutes = composer.durationMinutes || null;
      let reminderTimes = [...(composer.reminderTimes || [])];
      let remindBefore = composer.remindBefore || null;
      let isPastExplicit = false;
      const isPastTense = detectPastTense(words)
        || new RegExp(`\\b(?:${PROSE_DAY}|yesterday)\\s+(?:was|were|went|felt|flew)\\b`, 'i').test(words); // "Friday was fun"

      let dayInText = false; // the text itself names a day

      const matchedRanges = [];
      const recordMatches = (regex) => {
        if (!regex || !text) return;
        try {
          const flags = regex.flags.includes('g') ? regex.flags : regex.flags + 'g';
          const re = new RegExp(regex.source, flags);
          let m;
          let found = false;
          while ((m = re.exec(text)) !== null) {
            if (!m[0]) { re.lastIndex++; continue; }
            found = true;
            matchedRanges.push({ start: m.index, end: m.index + m[0].length });
          }
          // Fallback if a typo was normalized before matching (align against raw text via fuzzy copy)
          if (!found && normalized !== text) {
            const normM = normalized.match(new RegExp(regex.source, regex.flags.replace('g', '')));
            if (normM && normM[0]) {
              const escaped = normM[0].trim().replace(/\s+/g, '\\s+').replace(/tomorrow/i, 'tommor+ow|tomor+ow').replace(/every/i, 'eve?ry').replace(/christmas/i, 'ch(?:ir|ri)stmas')
                .replace(/:(15|20|30|45)/g, (_, m) => `(?::|\\s+)(?:${m}|${{ 15: 'fifteen', 20: 'twenty', 30: 'thirty', 45: 'forty[-\\s]five' }[m]})`)
                .replace(/(^|[^\d:|])(\d{1,2})(?![\d|)])/g, (all, pre, n) => { const w = Object.keys(SPOKEN_NUM_MAP).find(k => SPOKEN_NUM_MAP[k] === n); return w ? `${pre}(?:${n}|${w})` : all; })
                .replace(/([ap])m\b/i, '\\s*$1\\.?\\s*m\\.?');
              const rawRe = new RegExp(escaped, 'gi');
              let rm;
              while ((rm = rawRe.exec(text)) !== null) {
                if (!rm[0]) { rawRe.lastIndex++; continue; }
                matchedRanges.push({ start: rm.index, end: rm.index + rm[0].length });
              }
            }
          }
        } catch (err) {}
      };
      const stripMatch = (regex) => { recordMatches(regex); cleanText = cleanText.replace(regex, ' '); };
      const pad = n => String(n).padStart(2, '0');
      const setTimeFromHM = (h, min) => {
        const hhmm = `${pad(h)}:${pad(min)}`;
        if (!reminderTimes.includes(hhmm)) reminderTimes.push(hhmm);
        hasTime = true;
      };

      // Notes are kept exactly as written: no dates, times or repeats are read
      // from them. Only a day picked by hand in the When sheet counts.
      const isNote = composer.mode === 'notes';
      if (isNote) {
        cleanText = text;
        repeat = 'none';
      }

      if (text && !isNote) {
        let lower = normalized.toLowerCase();
        const DAY_RE = '(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|wed|thu|fri|sat)';
        const MONTH_RE = '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)';
        const HOL_RE = "(?:christmas\\s+eve|christmas|boxing\\s+day|new\\s+year'?s?|valentine'?s?|thanksgiving|halloween|canada\\s+day|independence\\s+day)";
        const DATE_TOK_RE = `(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?|${MONTH_RE}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH_RE}(?:,?\\s+\\d{4})?|${HOL_RE}|today|tomorrow|yesterday|(?:next\\s+|this\\s+)?${DAY_RE})`;

        // 0. "Remind me 30 minutes before the dentist tomorrow at 3pm": how early to alert
        const lead = composer.noLead ? null : lower.match(LEAD_RE);
        if (lead) {
          const n = lead[1] ? parseInt(lead[1], 10) : /^half/.test(lead[3]) ? 0.5 : 1;
          const unit = (lead[2] || lead[3]).match(/minute|hour|day|week/)[0];
          remindBefore = Math.round(n * { minute: 1, hour: 60, day: 1440, week: 10080 }[unit]);
          stripMatch(new RegExp(escapeRegex(lead[0]), 'i'));
          lower = lower.replace(lead[0], ' ');
        }

        // 0A. Exclusions ("except Sunday", "except weekends", "excluding Sat and Sun", "except Mon, Wed, Fri")
        const exclGroup = lower.match(/\b(?:except|excluding|excl\.?|not\s+on)\s+(weekends?|weekdays?)\b/i);
        if (exclGroup) {
          const days = exclGroup[1].toLowerCase().startsWith('weekend') ? [0, 6] : [1, 2, 3, 4, 5];
          repeatExcludeDays = [...new Set([...repeatExcludeDays, ...days])].sort((a, b) => a - b);
          stripMatch(new RegExp(escapeRegex(exclGroup[0]), 'i'));
          lower = lower.replace(exclGroup[0], ' ');
        } else {
          const DAY_OPT_PLURAL = '(?:sundays?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sun|mon|tue|wed|thu|fri|sat)';
          const exclDays = lower.match(new RegExp(`\\b(?:except|excluding|excl\\.?|not\\s+on)\\s+(${DAY_OPT_PLURAL}(?:(?:\\s*,\\s*(?:and\\s+)?|\\s+and\\s+|\\s*&\\s*)${DAY_OPT_PLURAL})*)\\b`, 'i'));
          if (exclDays) {
            const toks = exclDays[1].match(new RegExp(`\\b${DAY_OPT_PLURAL}\\b`, 'gi')) || [];
            const mapped = toks.map(t => parseWeekdayToken(t)).filter(x => x !== undefined);
            repeatExcludeDays = [...new Set([...repeatExcludeDays, ...mapped])].sort((a, b) => a - b);
            stripMatch(new RegExp(escapeRegex(exclDays[0]), 'i'));
            lower = lower.replace(exclDays[0], ' ');
          }
        }

        // 0. End-after count ("for 6 times", "end after 5 events", "stop after 10", "5 times")
        if (!repeatCount) {
          const cnt = lower.match(/\b(?:stop\s+after|end\s+after|for)\s+(\d+)\s*(?:times?|events?|weeks?|months?)?\b/)
            || lower.match(/\b(\d+)\s+times?\b/);
          if (cnt && !(cnt[0].startsWith('for ') && !/\b(?:times?|events?|weeks?|months?)\b/.test(cnt[0]))) {
            repeatCount = parseInt(cnt[1], 10);
            stripMatch(new RegExp(escapeRegex(cnt[0]), 'i'));
          }
        }

        // 0B. Date Ranges ("from Jan 15 to Feb 10", "starting Jan 5 ending Mar 1", "between Dec 28 and Jan 5")
        let rangeDetected = false;
        if (!composer.manualDateISO) {
          const rangeRes = [
            new RegExp(`\\bfrom\\s+(${DATE_TOK_RE})\\s+(?:to|through|until|-)\\s+(${DATE_TOK_RE})\\b`, 'i'),
            new RegExp(`\\bstarting\\s+(${DATE_TOK_RE})\\s+(?:ending|until|through|to)\\s+(${DATE_TOK_RE})\\b`, 'i'),
            new RegExp(`\\bbetween\\s+(${DATE_TOK_RE})\\s+and\\s+(${DATE_TOK_RE})\\b`, 'i')
          ];
          for (const re of rangeRes) {
            const rm = lower.match(re);
            if (rm) {
              const startD = parseSingleDatePhrase(rm[1], now, false);
              const endD = parseSingleDatePhrase(rm[2], now, false);
              if (startD && endD) {
                if (endD.getTime() < startD.getTime()) endD.setFullYear(endD.getFullYear() + 1);
                endD.setHours(23, 59, 59, 0);
                targetDate = startD;
                repeatUntil = endD.toISOString();
                dateDetected = true;
                rangeDetected = true;
                stripMatch(new RegExp(escapeRegex(rm[0]), 'i'));
                // Remove matched range from lower so single-date rules don't re-match inside it
                lower = lower.replace(rm[0], ' ');
                break;
              }
            }
          }
        }

        // 0C. "for the next N days" / "for N days"
        if (!repeatCount && !rangeDetected && repeat === 'none') {
          const nextNDays = lower.match(/\bfor\s+(?:the\s+next\s+)?(\d+)\s+days?\b/);
          if (nextNDays) {
            repeat = 'daily';
            repeatCount = parseInt(nextNDays[1], 10);
            if (!dateDetected) {
              targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);
              dateDetected = true;
            }
            stripMatch(new RegExp(escapeRegex(nextNDays[0]), 'i'));
            lower = lower.replace(nextNDays[0], ' ');
          }
        }

        // 1A. Multi-day monthly ("on the 10th and 19th of every month", "1st, 15th, and 30th of every month", "every month on the 10th and 19th", "10th & 19th monthly")
        if (repeat === 'none') {
          const SEP_RE = '(?:\\s*,\\s*(?:and\\s+)?|\\s+and\\s+|\\s*&\\s*)';
          const ORD_RE = '(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)?';
          const LIST_RE = `(\\d{1,2}(?:st|nd|rd|th)?(?:${SEP_RE}${ORD_RE})+)`;
          const multiM1 = lower.match(new RegExp(`\\b(?:on\\s+(?:the\\s+)?)?${LIST_RE}\\s+(?:of\\s+)?(?:every|each)\\s+month\\b`));
          const multiM2 = lower.match(new RegExp(`\\b(?:every\\s+month|each\\s+month|monthly)\\s+(?:on\\s+(?:the\\s+)?)?${LIST_RE}\\b`));
          const multiM3 = lower.match(new RegExp(`\\b(?:on\\s+(?:the\\s+)?)?${LIST_RE}\\s+monthly\\b`));
          const multiM = multiM1 || multiM2 || multiM3;
          if (multiM) {
            const nums = [...multiM[1].matchAll(/\d{1,2}/g)]
              .map(m => Math.max(1, Math.min(31, parseInt(m[0], 10))));
            repeatMonthDays = [...new Set(nums)].sort((a, b) => a - b);
            repeat = 'monthly';
            if (!dateDetected && repeatMonthDays.length) {
              targetDate = nextDateForMonthDays(repeatMonthDays, now);
              dateDetected = true;
            }
            stripMatch(new RegExp(escapeRegex(multiM[0]), 'i'));
          }
        }

        // 1B. Last day of every month
        if (repeat === 'none') {
          const lastDayM = lower.match(/\b(?:on\s+the\s+)?last\s+day\s+of\s+(?:every|each)\s+month\b|\bevery\s+month\s+on\s+the\s+last\s+day\b|\bend\s+of\s+every\s+month\b/);
          if (lastDayM) {
            repeat = 'monthly';
            repeatMonthDays = [-1];
            if (!dateDetected) {
              targetDate = nextDateForMonthDays([-1], now);
              dateDetected = true;
            }
            stripMatch(new RegExp(escapeRegex(lastDayM[0]), 'i'));
          }
        }

        // 1C. Nth weekday of every month ("1st Monday of every month", "last Friday of every month", "every first monday")
        if (repeat === 'none') {
          const ordPat = '(1st|first|2nd|second|3rd|third|4th|fourth|last)';
          const nthWd = lower.match(new RegExp(`\\b(?:on\\s+the\\s+)?${ordPat}\\s+(${DAY_RE})\\s+of\\s+(?:every|each)\\s+month\\b`))
            || lower.match(new RegExp(`\\b(?:every|each)\\s+${ordPat}\\s+(${DAY_RE})\\b`));
          if (nthWd) {
            const ordMap = { '1st': 1, first: 1, '2nd': 2, second: 2, '3rd': 3, third: 3, '4th': 4, fourth: 4, last: -1 };
            const nth = ordMap[nthWd[1]];
            const wd = parseWeekdayToken(nthWd[2]);
            repeat = 'monthly';
            repeatByDay = `${nth}${DAY_RRULE[wd]}`;
            if (!dateDetected) {
              let cand = getNthWeekdayOfMonth(now.getFullYear(), now.getMonth(), wd, nth);
              if (cand.getTime() <= now.getTime()) cand = getNthWeekdayOfMonth(now.getFullYear(), now.getMonth() + 1, wd, nth);
              targetDate = cand;
              dateDetected = true;
            }
            stripMatch(new RegExp(escapeRegex(nthWd[0]), 'i'));
          }
        }

        // 1C2. One-off nth weekday of this or next month ("last friday of the month", "first monday of next month")
        if (repeat === 'none' && !dateDetected) {
          const nthOne = lower.match(new RegExp(`\\b(?:on\\s+the\\s+|the\\s+)?(1st|first|2nd|second|3rd|third|4th|fourth|last)\\s+(${DAY_RE})\\s+of\\s+(the|this|next)\\s+month\\b`));
          if (nthOne) {
            const ordMap = { '1st': 1, first: 1, '2nd': 2, second: 2, '3rd': 3, third: 3, '4th': 4, fourth: 4, last: -1 };
            const nth = ordMap[nthOne[1]];
            const wd = parseWeekdayToken(nthOne[2]);
            const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
            let cand;
            if (nthOne[3] === 'next') cand = getNthWeekdayOfMonth(now.getFullYear(), now.getMonth() + 1, wd, nth);
            else {
              cand = getNthWeekdayOfMonth(now.getFullYear(), now.getMonth(), wd, nth);
              if (cand.getTime() < todayMid) cand = getNthWeekdayOfMonth(now.getFullYear(), now.getMonth() + 1, wd, nth);
            }
            targetDate = cand;
            dateDetected = true;
            stripMatch(new RegExp(escapeRegex(nthOne[0]), 'i'));
          }
        }

        // 1D. Shorthand multi-weekday ("every m/w/f", "every t/th")
        if (repeat === 'none') {
          const slash = parseShorthandSlashDays(lower);
          if (slash) {
            repeat = 'weekly';
            repeatDays = slash.days;
            if (!dateDetected) {
              const diffs = repeatDays.map(d => ((d - now.getDay() + 7) % 7) || 7);
              targetDate.setDate(targetDate.getDate() + Math.min(...diffs));
              targetDate.setHours(9, 0, 0, 0);
              dateDetected = true;
            }
            stripMatch(new RegExp(escapeRegex(slash.fullMatch), 'i'));
          }
        }

        // 1E. Intervals / biweekly / every other / quarterly / twice a week / once a month
        if (repeat === 'none') {
          const biwk = lower.match(new RegExp(`\\bbi-?weekly(?:\\s+(?:on\\s+)?(${DAY_RE}))?\\b`));
          const everyNWeeks = lower.match(new RegExp(`\\bevery\\s+(\\d+)\\s+weeks?(?:\\s+(?:on\\s+)?(${DAY_RE}))?\\b`));
          const everyOtherWd = lower.match(new RegExp(`\\bevery\\s+other\\s+(${DAY_RE})\\b`));
          const everyOtherUnit = lower.match(/\bevery\s+other\s+(day|week|month)\b/);
          const everyNDays = lower.match(/\bevery\s+(\d+)\s+days?\b/);
          const everyNMonths = lower.match(/\bevery\s+(\d+)\s+months?\b/);

          if (biwk || everyNWeeks) {
            const m = biwk || everyNWeeks;
            repeat = 'weekly';
            repeatInterval = biwk ? 2 : Math.max(1, parseInt(m[1], 10));
            const wdTok = biwk ? m[1] : m[2];
            if (wdTok) {
              const wd = parseWeekdayToken(wdTok);
              repeatDays = [wd];
              if (!dateDetected) {
                const diff = ((wd - now.getDay() + 7) % 7) || 7;
                targetDate.setDate(targetDate.getDate() + diff);
                targetDate.setHours(9, 0, 0, 0);
                dateDetected = true;
              }
            } else if (!dateDetected) {
              targetDate.setDate(targetDate.getDate() + 7 * repeatInterval);
              targetDate.setHours(9, 0, 0, 0);
              dateDetected = true;
            }
            stripMatch(new RegExp(escapeRegex(m[0]), 'i'));
          } else if (everyOtherWd) {
            const wd = parseWeekdayToken(everyOtherWd[1]);
            repeat = 'weekly';
            repeatInterval = 2;
            repeatDays = [wd];
            if (!dateDetected) {
              const diff = ((wd - now.getDay() + 7) % 7) || 7;
              targetDate.setDate(targetDate.getDate() + diff);
              targetDate.setHours(9, 0, 0, 0);
              dateDetected = true;
            }
            stripMatch(new RegExp(escapeRegex(everyOtherWd[0]), 'i'));
          } else if (everyOtherUnit) {
            repeatInterval = 2;
            if (everyOtherUnit[1] === 'day') { repeat = 'daily'; if (!dateDetected) { targetDate.setDate(targetDate.getDate() + 2); targetDate.setHours(9, 0, 0, 0); dateDetected = true; } }
            else if (everyOtherUnit[1] === 'week') { repeat = 'weekly'; if (!dateDetected) { targetDate.setDate(targetDate.getDate() + 14); targetDate.setHours(9, 0, 0, 0); dateDetected = true; } }
            else { repeat = 'monthly'; if (!dateDetected) { targetDate.setMonth(targetDate.getMonth() + 2); targetDate.setHours(9, 0, 0, 0); dateDetected = true; } }
            stripMatch(new RegExp(escapeRegex(everyOtherUnit[0]), 'i'));
          } else if (everyNDays) {
            repeat = 'daily';
            repeatInterval = Math.max(1, parseInt(everyNDays[1], 10));
            if (!dateDetected) { targetDate.setDate(targetDate.getDate() + repeatInterval); targetDate.setHours(9, 0, 0, 0); dateDetected = true; }
            stripMatch(new RegExp(escapeRegex(everyNDays[0]), 'i'));
          } else if (everyNMonths) {
            repeat = 'monthly';
            repeatInterval = Math.max(1, parseInt(everyNMonths[1], 10));
            if (!dateDetected) { targetDate.setMonth(targetDate.getMonth() + repeatInterval); targetDate.setHours(9, 0, 0, 0); dateDetected = true; }
            stripMatch(new RegExp(escapeRegex(everyNMonths[0]), 'i'));
          } else if (/\b(?:quarterly|every\s+quarter)\b/.test(lower)) {
            repeat = 'monthly';
            repeatInterval = 3;
            if (!dateDetected) { targetDate.setMonth(targetDate.getMonth() + 3); targetDate.setHours(9, 0, 0, 0); dateDetected = true; }
            stripMatch(/\b(?:quarterly|every\s+quarter)\b/i);
          } else if (/\btwice\s+a\s+week\b/.test(lower)) {
            repeat = 'weekly';
            repeatDays = [1, 4];
            if (!dateDetected) {
              const diffs = repeatDays.map(d => ((d - now.getDay() + 7) % 7) || 7);
              targetDate.setDate(targetDate.getDate() + Math.min(...diffs));
              targetDate.setHours(9, 0, 0, 0); dateDetected = true;
            }
            stripMatch(/\btwice\s+a\s+week\b/i);
          } else if (/\bonce\s+a\s+month\b/.test(lower)) {
            repeat = 'monthly';
            repeatMonthDays = [now.getDate()];
            if (!dateDetected) { targetDate.setMonth(targetDate.getMonth() + 1); targetDate.setHours(9, 0, 0, 0); dateDetected = true; }
            stripMatch(/\bonce\s+a\s+month\b/i);
          }
        }

        // 1F. Multi-weekday recurrence ("every tue and thur", "every mon, wed and fri")
        if (repeat === 'none') {
          // "every mon and wed", "every mon wed", or a bare list of two or more days ("gym mon wed fri") when not past tense.
          const multiDay = (() => {
            const m = lower.match(new RegExp(`\\b(every\\s+|on\\s+)?(${DAY_RE}(?:(?:\\s*,\\s*(?:and\\s+)?|\\s+and\\s+|\\s*&\\s*|\\s+)${DAY_RE})+)\\b`));
            if (!m || (isPastTense && !/^every/.test(m[1] || ''))) return null;
            return [m[0], m[2]];
          })();
          if (multiDay) {
            const tokens = multiDay[1].match(new RegExp(`\\b${DAY_RE}\\b`, 'g')) || [];
            repeatDays = [...new Set(tokens.map(parseWeekdayToken))].sort((a, b) => a - b);
            repeat = 'weekly';
            if (!dateDetected && repeatDays.length) {
              const diffs = repeatDays.map(d => ((d - now.getDay() + 7) % 7) || 7);
              targetDate.setDate(targetDate.getDate() + Math.min(...diffs));
              targetDate.setHours(9, 0, 0, 0);
              dateDetected = true;
            }
            stripMatch(new RegExp(escapeRegex(multiDay[0]), 'i'));
          }
        }

        // 1G. Yearly / annual ("every year on May 12", "annually on July 4", "yearly on Dec 25")
        if (repeat === 'none') {
          const yearlyMatch = lower.match(new RegExp(`\\b(?:every\\s+year|each\\s+year|yearly|annually)(?:\\s+(?:on\\s+)?(${MONTH_RE})\\s+(\\d{1,2})(?:st|nd|rd|th)?)?\\b`));
          if (yearlyMatch) {
            repeat = 'yearly';
            if (!dateDetected) {
              if (yearlyMatch[1] && yearlyMatch[2]) {
                targetDate = new Date(now.getFullYear(), parseMonthToken(yearlyMatch[1]), parseInt(yearlyMatch[2], 10), 9, 0, 0, 0);
                if (targetDate.getTime() < now.getTime() - 86400000) targetDate.setFullYear(targetDate.getFullYear() + 1);
              } else {
                targetDate.setFullYear(targetDate.getFullYear() + 1);
                targetDate.setHours(9, 0, 0, 0);
              }
              dateDetected = true;
            }
            stripMatch(new RegExp(escapeRegex(yearlyMatch[0]), 'i'));
          }
        }

        // 1H. Single-day monthly, daily, weekdays, weekends, weekly
        let partOfDay = null, partSetsDate = false; // "every night": when it happens, and whether it chose the day
        if (repeat === 'none') {
          const everyPartOfDay = lower.match(/\b(?:every|each)\s+(morning|afternoon|evening|night)\b/);
          const nthOfEveryMonth = lower.match(/\b(?:on\s+the\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+of\s+(?:every|each)\s+month\b/);
          const everyMonthOnNth = lower.match(/\b(?:every\s+month|each\s+month|monthly)(?:\s+on\s+(?:the\s+)?)?(\d{1,2})?(?:st|nd|rd|th)?\b/);
          if (nthOfEveryMonth) {
            repeat = 'monthly';
            const dayNum = Math.max(1, Math.min(31, parseInt(nthOfEveryMonth[1], 10)));
            repeatMonthDays = [dayNum];
            if (!dateDetected) {
              targetDate = nextDateForMonthDays(repeatMonthDays, now);
              dateDetected = true;
            }
            stripMatch(new RegExp(escapeRegex(nthOfEveryMonth[0]), 'i'));
          } else if (everyMonthOnNth) {
            repeat = 'monthly';
            const dayNum = everyMonthOnNth[1] ? Math.max(1, Math.min(31, parseInt(everyMonthOnNth[1], 10))) : now.getDate();
            repeatMonthDays = [dayNum];
            if (!dateDetected) {
              targetDate = nextDateForMonthDays(repeatMonthDays, now);
              dateDetected = true;
            }
            stripMatch(new RegExp(escapeRegex(everyMonthOnNth[0]), 'i'));
          } else if (everyPartOfDay) {
            repeat = 'daily';
            partOfDay = everyPartOfDay[1];
            if (!dateDetected) { targetDate.setHours(9, 0, 0, 0); dateDetected = true; partSetsDate = true; }
            stripMatch(new RegExp(escapeRegex(everyPartOfDay[0]), 'i'));
            lower = lower.replace(everyPartOfDay[0], ' ');
          } else if (/\b(?:every\s*day|everyday|daily)\b/.test(lower)) {
            repeat = 'daily';
            if (!dateDetected) { targetDate.setDate(targetDate.getDate() + 1); targetDate.setHours(9, 0, 0, 0); dateDetected = true; }
            stripMatch(/\b(?:every\s*day|everyday|daily)\b/i);
          } else if (/\b(?:on\s+)?(?:every\s*weekday|weekdays|mon\s*-\s*fri)\b/.test(lower)) {
            repeat = 'weekdays';
            if (!dateDetected) { targetDate.setDate(targetDate.getDate() + 1); targetDate.setHours(9, 0, 0, 0); dateDetected = true; }
            stripMatch(/\b(?:on\s+)?(?:every\s*weekday|weekdays|mon\s*-\s*fri)\b/i);
          } else if (/\b(?:on\s+)?(?:every\s*weekend|weekends)\b/.test(lower)) {
            repeat = 'weekends';
            if (!dateDetected) {
              const daysToSat = ((6 - now.getDay() + 7) % 7) || 7;
              targetDate.setDate(targetDate.getDate() + (now.getDay() === 6 ? 1 : daysToSat));
              targetDate.setHours(9, 0, 0, 0);
              dateDetected = true;
            }
            stripMatch(/\b(?:on\s+)?(?:every\s*weekend|weekends)\b/i);
          } else if (/\b(?:every\s*week|weekly)\b/.test(lower)) {
            repeat = 'weekly';
            if (!dateDetected) { targetDate.setDate(targetDate.getDate() + 7); targetDate.setHours(9, 0, 0, 0); dateDetected = true; }
            stripMatch(/\b(?:every\s*week|weekly)\b/i);
          }
        }

        // "every 3 days starting Sunday"
        if (repeat !== 'none' && !rangeDetected && !composer.manualDateISO) {
          const st = lower.match(new RegExp(`\\b(?:starting|beginning|from)\\s+(?:on\\s+)?(${DATE_TOK_RE})\\b`));
          const first = st && parseSingleDatePhrase(st[1], now, false);
          if (first) {
            const days = repeatDays.length ? repeatDays : repeat === 'weekdays' ? [1, 2, 3, 4, 5] : repeat === 'weekends' ? [0, 6] : [];
            for (let g = 0; days.length && !days.includes(first.getDay()) && g < 7; g++) first.setDate(first.getDate() + 1);
            targetDate = first; dateDetected = true; partSetsDate = false;
            stripMatch(new RegExp(escapeRegex(st[0]), 'i'));
            lower = lower.replace(st[0], ' ');
          }
        }

        // If a date range was given without an explicit recurrence, repeat daily across the range
        if (rangeDetected && repeat === 'none') {
          repeat = 'daily';
        }

        // 2. Past-Event Logging ("2 hours ago", "last week", "last Tuesday", "last night", "day before yesterday")
        if (!composer.manualDateISO && !dateDetected) {
          const halfHrAgo = lower.match(/\bhalf\s+an\s+hour\s+ago\b/);
          const anHrAgo = lower.match(/\ban\s+hour\s+ago\b/);
          const nTimeAgo = lower.match(/\b(\d+)\s+(hour|minute)s?\s+ago\b/);
          const aUnitAgo = lower.match(/\ba\s+(day|week|month)\s+ago\b/);
          const nDateAgo = lower.match(/\b(\d+)\s+(day|week|month)s?\s+ago\b/);
          const lastWd = lower.match(new RegExp(`\\b(?:last|this\\s+past)\\s+(${DAY_RE})\\b`));

          if (halfHrAgo) {
            targetDate = new Date(now.getTime() - 30 * 60000);
            dateDetected = true; isPastExplicit = true;
            setTimeFromHM(targetDate.getHours(), targetDate.getMinutes());
            stripMatch(new RegExp(escapeRegex(halfHrAgo[0]), 'i'));
          } else if (anHrAgo) {
            targetDate = new Date(now.getTime() - 60 * 60000);
            dateDetected = true; isPastExplicit = true;
            setTimeFromHM(targetDate.getHours(), targetDate.getMinutes());
            stripMatch(new RegExp(escapeRegex(anHrAgo[0]), 'i'));
          } else if (nTimeAgo) {
            const n = parseInt(nTimeAgo[1], 10);
            targetDate = new Date(now.getTime() - (nTimeAgo[2] === 'hour' ? n * 3600000 : n * 60000));
            dateDetected = true; isPastExplicit = true;
            setTimeFromHM(targetDate.getHours(), targetDate.getMinutes());
            stripMatch(new RegExp(escapeRegex(nTimeAgo[0]), 'i'));
          } else if (aUnitAgo) {
            if (aUnitAgo[1] === 'day') targetDate.setDate(targetDate.getDate() - 1);
            else if (aUnitAgo[1] === 'week') targetDate.setDate(targetDate.getDate() - 7);
            else targetDate.setMonth(targetDate.getMonth() - 1);
            dateDetected = true; isPastExplicit = true;
            stripMatch(new RegExp(escapeRegex(aUnitAgo[0]), 'i'));
          } else if (nDateAgo) {
            const n = parseInt(nDateAgo[1], 10);
            if (nDateAgo[2] === 'day') targetDate.setDate(targetDate.getDate() - n);
            else if (nDateAgo[2] === 'week') targetDate.setDate(targetDate.getDate() - n * 7);
            else targetDate.setMonth(targetDate.getMonth() - n);
            dateDetected = true; isPastExplicit = true;
            stripMatch(new RegExp(escapeRegex(nDateAgo[0]), 'i'));
          } else if (/\bday\s+before\s+yesterday\b/.test(lower)) {
            targetDate.setDate(targetDate.getDate() - 2);
            dateDetected = true; isPastExplicit = true;
            stripMatch(/\b(?:on\s+)?day\s+before\s+yesterday\b/i);
          } else if (/\blast\s+night\b/.test(lower)) {
            targetDate.setDate(targetDate.getDate() - 1);
            targetDate.setHours(20, 0, 0, 0);
            dateDetected = true; isPastExplicit = true;
            setTimeFromHM(20, 0);
            stripMatch(/\blast\s+night\b/i);
          } else if (/\blast\s+week\b/.test(lower)) {
            targetDate.setDate(targetDate.getDate() - 7);
            dateDetected = true; isPastExplicit = true;
            stripMatch(/\blast\s+week\b/i);
          } else if (/\bthe\s+other\s+day\b/.test(lower)) {
            targetDate.setDate(targetDate.getDate() - 3);
            dateDetected = true; isPastExplicit = true;
            stripMatch(/\bthe\s+other\s+day\b/i);
          } else if (/\bearlier\s+today\b/.test(lower)) {
            targetDate = new Date(now.getTime() - 2 * 3600000);
            dateDetected = true; isPastExplicit = true;
            stripMatch(/\bearlier\s+today\b/i);
          } else if (/\byesterday\s+(morning|afternoon|evening)\b/.test(lower)) {
            const ym = lower.match(/\byesterday\s+(morning|afternoon|evening)\b/);
            const dh = db.settings.dayHours || { morning: '09:00', afternoon: '15:00', evening: '18:00' };
            const [h, mn] = (dh[ym[1]] || '09:00').split(':').map(Number);
            targetDate.setDate(targetDate.getDate() - 1);
            targetDate.setHours(h, mn, 0, 0);
            dateDetected = true; isPastExplicit = true;
            setTimeFromHM(h, mn);
            stripMatch(new RegExp(escapeRegex(ym[0]), 'i'));
          } else if (/\blast\s+month\b/.test(lower)) {
            targetDate.setMonth(targetDate.getMonth() - 1);
            dateDetected = true; isPastExplicit = true;
            stripMatch(/\blast\s+month\b/i);
          } else if (lastWd) {
            const wd = parseWeekdayToken(lastWd[1]);
            const back = ((now.getDay() - wd + 7) % 7) || 7;
            targetDate.setDate(targetDate.getDate() - back);
            dateDetected = true; isPastExplicit = true;
            stripMatch(new RegExp(escapeRegex(lastWd[0]), 'i'));
          }
        }

        // 3. Holiday + offset ("5 days after christmas", "2 days before thanksgiving")
        if (!composer.manualDateISO && !dateDetected) {
          const holOff = lower.match(new RegExp(`\\b(\\d+)\\s+(day|week)s?\\s+(after|before)\\s+(${HOL_RE})\\b`));
          if (holOff) {
            const base = resolveHolidayDate(holOff[4], now, isPastTense);
            if (base) {
              const mult = (holOff[3] === 'before' ? -1 : 1) * (holOff[2] === 'week' ? 7 : 1);
              base.setDate(base.getDate() + parseInt(holOff[1], 10) * mult);
              targetDate = base; dateDetected = true;
              stripMatch(new RegExp(escapeRegex(holOff[0]), 'i'));
            }
          } else {
            const holOnly = lower.match(new RegExp(`\\b(?:on\\s+)?(${HOL_RE})\\b`));
            if (holOnly) {
              const base = resolveHolidayDate(holOnly[1], now, isPastTense);
              if (base) {
                targetDate = base; dateDetected = true;
                // "Christmas dinner" keeps its name; "call Mum on Christmas" does not need it.
                const names = new RegExp(`${escapeRegex(holOnly[0])}(?=\\s+(?:dinner|lunch|brunch|breakfast|party|service|mass|day|eve|call)\\b)`, 'i');
                if (names.test(lower)) recordMatches(names);
                else stripMatch(new RegExp(escapeRegex(holOnly[0]), 'i'));
              }
            }
          }
        }

        // 4. Relative dates & explicit calendar dates
        if (!composer.manualDateISO && !dateDetected) {
          const inHalfHr = lower.match(/\bin\s+half\s+an\s+hour\b/);
          const inAnHr = lower.match(/\bin\s+an\s+hour\b/);
          const fromNow = lower.match(/\b(\d+|an?)\s+(minute|hour|day|week|month)s?\s+from\s+now\b/);
          const inTimeUnits = lower.match(/\bin\s+(\d+)\s+(hour|minute)s?\b/);
          const inAUnit = lower.match(/\bin\s+a\s+(day|week|month)\b/);
          const endOfMonthName = lower.match(new RegExp(`\\b(?:by\\s+)?(?:the\\s+)?end\\s+of\\s+(${MONTH_RE})\\b`));
          const inDateUnits = lower.match(/\bin\s+(\d+)\s+(day|week|month)s?\b/);
          const weekFromDay = lower.match(new RegExp(`\\ba\\s+week\\s+from\\s+(today|tomorrow|${DAY_RE})\\b`));

          if (fromNow) {
            const n = parseInt(fromNow[1], 10) || 1, unit = fromNow[2];
            if (unit === 'minute' || unit === 'hour') {
              targetDate = new Date(now.getTime() + n * (unit === 'hour' ? 3600000 : 60000));
              setTimeFromHM(targetDate.getHours(), targetDate.getMinutes());
            } else {
              if (unit === 'month') targetDate.setMonth(targetDate.getMonth() + n);
              else targetDate.setDate(targetDate.getDate() + n * (unit === 'week' ? 7 : 1));
              targetDate.setHours(9, 0, 0, 0);
            }
            dateDetected = true;
            stripMatch(new RegExp(escapeRegex(fromNow[0]), 'i'));
          } else if (inHalfHr) {
            targetDate = new Date(now.getTime() + 30 * 60000);
            dateDetected = true;
            setTimeFromHM(targetDate.getHours(), targetDate.getMinutes());
            stripMatch(new RegExp(escapeRegex(inHalfHr[0]), 'i'));
          } else if (inAnHr) {
            targetDate = new Date(now.getTime() + 60 * 60000);
            dateDetected = true;
            setTimeFromHM(targetDate.getHours(), targetDate.getMinutes());
            stripMatch(new RegExp(escapeRegex(inAnHr[0]), 'i'));
          } else if (inTimeUnits) {
            const n = parseInt(inTimeUnits[1], 10);
            if (inTimeUnits[2] === 'hour') targetDate.setHours(targetDate.getHours() + n);
            else targetDate.setMinutes(targetDate.getMinutes() + n);
            dateDetected = true;
            setTimeFromHM(targetDate.getHours(), targetDate.getMinutes());
            stripMatch(new RegExp(escapeRegex(inTimeUnits[0]), 'i'));
          } else if (weekFromDay) {
            const base = parseSingleDatePhrase(weekFromDay[1], now, false) || new Date(now);
            base.setDate(base.getDate() + 7);
            base.setHours(9, 0, 0, 0);
            targetDate = base; dateDetected = true;
            stripMatch(new RegExp(escapeRegex(weekFromDay[0]), 'i'));
          } else if (/\bday\s+after\s+tomorrow\b/.test(lower)) {
            targetDate.setDate(targetDate.getDate() + 2); targetDate.setHours(9, 0, 0, 0); dateDetected = true;
            stripMatch(/\b(?:on\s+)?day\s+after\s+tomorrow\b/i);
          } else if (/\btomorrow\s+(morning|afternoon|evening|night)\b/.test(lower)) {
            const tm = lower.match(/\btomorrow\s+(morning|afternoon|evening|night)\b/);
            const dh = db.settings.dayHours || { morning: '09:00', afternoon: '15:00', evening: '18:00' };
            const [h, mn] = tm[1] === 'night' ? [20, 0] : (dh[tm[1]] || '09:00').split(':').map(Number);
            targetDate.setDate(targetDate.getDate() + 1);
            targetDate.setHours(h, mn, 0, 0);
            dateDetected = true;
            setTimeFromHM(h, mn);
            stripMatch(new RegExp(escapeRegex(tm[0]), 'i'));
          } else if (/\btomorrow\b/.test(lower)) {
            targetDate.setDate(targetDate.getDate() + 1); targetDate.setHours(9, 0, 0, 0); dateDetected = true;
            stripMatch(/\btomorrow\b/i);
          } else if (/\byesterday\b/.test(lower)) {
            targetDate.setDate(targetDate.getDate() - 1); dateDetected = true; isPastExplicit = true;
            stripMatch(/\byesterday\b/i);
          } else if (/\btoday\b/.test(lower)) {
            dateDetected = true;
            stripMatch(/\b(?:for\s+|on\s+)?today\b/i);
          } else if (/\b(?:by\s+)?(?:eoy|end\s+of\s+year)\b/.test(lower)) {
            targetDate = new Date(now.getFullYear(), 11, 31, 9, 0, 0, 0);
            dateDetected = true;
            stripMatch(/\b(?:by\s+)?(?:eoy|end\s+of\s+year)\b/i);
          } else if (/\b(?:by\s+)?(?:eow|end\s+of\s+week)\b/.test(lower)) {
            const diff = (5 - now.getDay() + 7) % 7;
            targetDate.setDate(targetDate.getDate() + (diff === 0 && now.getHours() >= 17 ? 7 : diff));
            targetDate.setHours(17, 0, 0, 0);
            dateDetected = true;
            setTimeFromHM(17, 0);
            stripMatch(/\b(?:by\s+)?(?:eow|end\s+of\s+week)\b/i);
          } else if (/\b(?:by\s+)?(?:eod|end\s+of\s+day)\b/.test(lower)) {
            targetDate.setHours(17, 0, 0, 0);
            dateDetected = true;
            setTimeFromHM(17, 0);
            stripMatch(/\b(?:by\s+)?(?:eod|end\s+of\s+day)\b/i);
          } else if (endOfMonthName) {
            const mo = parseMonthToken(endOfMonthName[1]);
            targetDate = new Date(now.getFullYear(), mo + 1, 0, 9, 0, 0, 0);
            if (targetDate.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) {
              targetDate = new Date(now.getFullYear() + 1, mo + 1, 0, 9, 0, 0, 0);
            }
            dateDetected = true;
            stripMatch(new RegExp(escapeRegex(endOfMonthName[0]), 'i'));
          } else if (/\b(?:by\s+)?(?:eom|(?:the\s+)?end\s+of\s+(?:the\s+|this\s+)?month)\b/.test(lower)) {
            targetDate = new Date(now.getFullYear(), now.getMonth() + 1, 0, 9, 0, 0, 0);
            dateDetected = true;
            stripMatch(/\b(?:by\s+)?(?:eom|(?:the\s+)?end\s+of\s+(?:the\s+|this\s+)?month)\b/i);
          } else if (/\b(?:next|this)\s+weekend\b/.test(lower)) {
            const m = lower.match(/\b(next|this)\s+weekend\b/);
            const diff = ((6 - now.getDay() + 7) % 7) || (m[1] === 'next' ? 7 : 0);
            targetDate.setDate(targetDate.getDate() + diff + (m[1] === 'next' && diff <= 2 ? 7 : 0));
            targetDate.setHours(9, 0, 0, 0); dateDetected = true;
            stripMatch(/\b(?:on\s+)?(?:next|this)\s+weekend\b/i);
          } else if (/\bnext\s+week\b/.test(lower)) {
            targetDate.setDate(targetDate.getDate() + 7); targetDate.setHours(9, 0, 0, 0); dateDetected = true;
            stripMatch(/\bnext\s+week\b/i);
          } else if (/\bnext\s+month\b/.test(lower)) {
            targetDate.setMonth(targetDate.getMonth() + 1); targetDate.setHours(9, 0, 0, 0); dateDetected = true;
            stripMatch(/\bnext\s+month\b/i);
          } else if (inAUnit) {
            if (inAUnit[1] === 'day') targetDate.setDate(targetDate.getDate() + 1);
            else if (inAUnit[1] === 'week') targetDate.setDate(targetDate.getDate() + 7);
            else targetDate.setMonth(targetDate.getMonth() + 1);
            targetDate.setHours(9, 0, 0, 0); dateDetected = true;
            stripMatch(new RegExp(escapeRegex(inAUnit[0]), 'i'));
          } else if (inDateUnits) {
            const n = parseInt(inDateUnits[1], 10);
            if (inDateUnits[2] === 'day') targetDate.setDate(targetDate.getDate() + n);
            else if (inDateUnits[2] === 'week') targetDate.setDate(targetDate.getDate() + n * 7);
            else targetDate.setMonth(targetDate.getMonth() + n);
            targetDate.setHours(9, 0, 0, 0); dateDetected = true;
            stripMatch(new RegExp(escapeRegex(inDateUnits[0]), 'i'));
          } else {
            const isoMatch = lower.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
            const slashDate = lower.match(/\b(?:on\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
            const monthDay = lower.match(new RegExp(`\\b(?:on\\s+)?(${MONTH_RE})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`));
            const dayMonth = lower.match(new RegExp(`\\b(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_RE})(?:,?\\s+(\\d{4}))?\\b`));
            const nextWeekday = lower.match(new RegExp(`\\b(next|on|this|every)\\s+(${DAY_RE})\\b`));
            const bareWeekday = lower.match(new RegExp(`\\b(${DAY_RE})\\b`));
            const onTheNth = lower.match(/\bon\s+the\s+(\d{1,2})(?:st|nd|rd|th)\b/);
            const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

            if (isoMatch) {
              targetDate = new Date(parseInt(isoMatch[1], 10), parseInt(isoMatch[2], 10) - 1, parseInt(isoMatch[3], 10), 9, 0, 0, 0);
              dateDetected = true;
              stripMatch(/\b(?:on\s+)?\d{4}-\d{1,2}-\d{1,2}\b/i);
            } else if (slashDate) {
              const mm = parseInt(slashDate[1], 10), dd = parseInt(slashDate[2], 10);
              if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
                let yy = slashDate[3] ? parseInt(slashDate[3], 10) : now.getFullYear();
                if (yy < 100) yy += 2000;
                targetDate = new Date(yy, mm - 1, dd, 9, 0, 0, 0);
                if (!slashDate[3]) {
                  if (isPastTense && targetDate.getTime() > todayMid) targetDate.setFullYear(targetDate.getFullYear() - 1);
                  else if (!isPastTense && targetDate.getTime() < now.getTime() - 86400000 && !isJustPast(targetDate, now, words, composer.mode)) targetDate.setFullYear(targetDate.getFullYear() + 1);
                }
                if (targetDate.getTime() < todayMid) isPastExplicit = true;
                dateDetected = true;
                stripMatch(new RegExp(escapeRegex(slashDate[0]), 'i'));
              }
            } else if (monthDay) {
              const explicitYear = monthDay[3] ? parseInt(monthDay[3], 10) : null;
              targetDate = new Date(explicitYear !== null ? explicitYear : now.getFullYear(), parseMonthToken(monthDay[1]), parseInt(monthDay[2], 10), 9, 0, 0, 0);
              if (explicitYear === null) {
                if (isPastTense && targetDate.getTime() > todayMid) targetDate.setFullYear(targetDate.getFullYear() - 1);
                else if (!isPastTense && targetDate.getTime() < now.getTime() - 86400000 && !isJustPast(targetDate, now, words, composer.mode)) targetDate.setFullYear(targetDate.getFullYear() + 1);
              }
              if (targetDate.getTime() < todayMid) isPastExplicit = true;
              dateDetected = true;
              stripMatch(new RegExp(escapeRegex(monthDay[0]), 'i'));
            } else if (dayMonth) {
              const explicitYear = dayMonth[3] ? parseInt(dayMonth[3], 10) : null;
              targetDate = new Date(explicitYear !== null ? explicitYear : now.getFullYear(), parseMonthToken(dayMonth[2]), parseInt(dayMonth[1], 10), 9, 0, 0, 0);
              if (explicitYear === null) {
                if (isPastTense && targetDate.getTime() > todayMid) targetDate.setFullYear(targetDate.getFullYear() - 1);
                else if (!isPastTense && targetDate.getTime() < now.getTime() - 86400000 && !isJustPast(targetDate, now, words, composer.mode)) targetDate.setFullYear(targetDate.getFullYear() + 1);
              }
              if (targetDate.getTime() < todayMid) isPastExplicit = true;
              dateDetected = true;
              stripMatch(new RegExp(escapeRegex(dayMonth[0]), 'i'));
            } else if (nextWeekday) {
              const targetDay = parseWeekdayToken(nextWeekday[2]);
              const kw = nextWeekday[1].toLowerCase();
              if (isPastTense && kw !== 'next' && kw !== 'every') {
                const back = ((now.getDay() - targetDay + 7) % 7) || 7;
                targetDate.setDate(targetDate.getDate() - back);
                targetDate.setHours(9, 0, 0, 0);
                dateDetected = true;
                isPastExplicit = true;
              } else {
                const diff = ((targetDay - targetDate.getDay() + 7) % 7) || 7;
                targetDate.setDate(targetDate.getDate() + diff);
                targetDate.setHours(9, 0, 0, 0); dateDetected = true;
                if (kw === 'every' && repeat === 'none') { repeat = 'weekly'; repeatDays = [targetDay]; }
              }
              stripMatch(new RegExp(escapeRegex(nextWeekday[0]), 'i'));
            } else if (bareWeekday) {
              const targetDay = parseWeekdayToken(bareWeekday[1]);
              if (isPastTense) {
                const back = ((now.getDay() - targetDay + 7) % 7) || 7;
                targetDate.setDate(targetDate.getDate() - back);
                targetDate.setHours(9, 0, 0, 0);
                dateDetected = true;
                isPastExplicit = true;
              } else {
                const diff = ((targetDay - now.getDay() + 7) % 7) || 7;
                targetDate.setDate(targetDate.getDate() + diff);
                targetDate.setHours(9, 0, 0, 0); dateDetected = true;
              }
              stripMatch(new RegExp(`\\b${escapeRegex(bareWeekday[1])}\\b`, 'i'));
            } else if (onTheNth) {
              const dayNum = Math.max(1, Math.min(31, parseInt(onTheNth[1], 10)));
              if (isPastTense) {
                let cand = new Date(now.getFullYear(), now.getMonth(), dayNum, 9, 0, 0, 0);
                if (cand.getTime() > todayMid) cand = new Date(now.getFullYear(), now.getMonth() - 1, dayNum, 9, 0, 0, 0);
                targetDate = cand;
                isPastExplicit = true;
              } else {
                targetDate = nextDateForMonthDays([dayNum], now);
              }
              dateDetected = true;
              stripMatch(new RegExp(escapeRegex(onTheNth[0]), 'i'));
            }
          }
        }

        // 5. Times, Ranges (with colonless, dot, 24-hr & duration), Spoken Phrases & Time-of-Day Keywords
        const dateWasExplicitBeforeTime = dateDetected;
        dayInText = dateDetected && !composer.manualDateISO;
        if (!composer.reminderTimes.length && !composer.manualHasTime) {
          const isEveningHint = /\b(?:tonight|evening|night)\b/.test(lower) || partOfDay === 'evening' || partOfDay === 'night';
          const isMorningHint = !isEveningHint && (/\bmorning\b/.test(lower) || partOfDay === 'morning');
          // What the entry is about says which half of the day a bare hour means.
          const isWaking = /\b(?:woke|wake|waking|got\s+up|get\s+up|alarm|breakfast|sunrise)\b/.test(lower) && !/\bnap\b/.test(lower);
          const isBedtime = /\b(?:(?:went|go|going|got|get|getting)\s+to\s+(?:bed|sleep)|bedtime|slept\s+at|(?:fell|fall)\s+asleep|asleep\s+(?:at|by))\b/.test(lower);
          const isEveningOut = /\b(?:dinner|supper|drinks|concert|movie|gig|party)\b/.test(lower);

          // Flexible parser for h:mm, h.mm, colonless hmm/hhmm (330, 0930, 1530), or bare h
          const parseFlexTime = (tok, ap = null, fallbackAp = null, allowBarePMGuess = false) => {
            const s = String(tok || '').trim();
            let h = 0, m = 0, hasSep = false, isColonless = false;
            if (/[:.]/.test(s)) {
              const parts = s.split(/[:.]/);
              h = parseInt(parts[0], 10); m = parseInt(parts[1], 10); hasSep = true;
            } else if (s.length === 4) {
              h = parseInt(s.slice(0, 2), 10); m = parseInt(s.slice(2), 10); isColonless = true;
            } else if (s.length === 3) {
              h = parseInt(s.slice(0, 1), 10); m = parseInt(s.slice(1), 10); isColonless = true;
            } else {
              h = parseInt(s, 10); m = 0;
            }
            if (isNaN(h) || isNaN(m) || m < 0 || m > 59 || h < 0 || h > 23) return null;
            const useAp = ap || fallbackAp;
            if (useAp === 'pm' && h < 12) h += 12;
            else if (useAp === 'am' && h === 12) h = 0;
            else if (!useAp && h >= 1 && h <= 12 && allowBarePMGuess) {
              if (isBedtime) h = h === 12 ? 0 : h >= 6 ? h + 12 : h;
              else if (isEveningHint && h < 12) h += 12;
              else if (isMorningHint && h < 12) { /* as said */ }
              else if (isWaking && h < 12) { /* as said */ }
              else if (isEveningOut && h >= 5 && h < 12) h += 12;
              else if (h >= 1 && h <= 6) h += 12;
            }
            return { h, m, total: h * 60 + m, explicitAp: !!ap, hasSep, isColonless };
          };

          const commitRange = (st, en, matchStr, hasStartAp) => {
            if (!st || !en) return false;
            let diff = en.total - st.total;
            if (diff <= 0) {
              // e.g. "from 11am until 130" -> 130 means 13:30 (PM), not 1:30 AM
              if (!en.explicitAp && en.h < 12 && (en.total + 720) > st.total) {
                diff = (en.total + 720) - st.total;
              } else {
                diff += hasStartAp ? 1440 : 720;
              }
            }
            if (diff > 0 && diff <= 1440 && !durationMinutes) durationMinutes = diff;
            setTimeFromHM(st.h, st.m);
            targetDate.setHours(st.h, st.m, 0, 0);
            dateDetected = true;
            stripMatch(new RegExp(escapeRegex(matchStr), 'i'));
            lower = lower.replace(matchStr, ' ');
            return true;
          };

          const TIME_FLEX_TOK = '(?:[01]?\\d|2[0-3])[:.][0-5]\\d|(?:[01]\\d|2[0-3])[0-5]\\d|\\d[0-5]\\d|\\d{1,2}';
          const flexRangeRe = new RegExp(`\\b(?:from\\s+|at\\s+)?(${TIME_FLEX_TOK})\\s*(am|pm)?\\s*(?:-|–|to|until)\\s*(${TIME_FLEX_TOK})\\s*(am|pm)?\\b`, 'i');
          const rm = lower.match(flexRangeRe);
          let rangeMatched = false;
          if (rm) {
            const raw1 = rm[1], ap1 = rm[2] ? rm[2].toLowerCase() : null;
            const raw2 = rm[3], ap2 = rm[4] ? rm[4].toLowerCase() : null;
            // Require strong time signal (am/pm on either side, separator : or ., or 3-4 digit time token)
            const hasTimeSignal = !!(ap1 || ap2 || /[:.]/.test(raw1) || /[:.]/.test(raw2) || raw1.length >= 3 || raw2.length >= 3);
            if (hasTimeSignal) {
              // Avoid misparsing "2027-2028" or "Jan 15 to 20" (where both are 4-digit years or plain small ints with no am/pm/sep)
              const looksLikeYearRange = (!ap1 && !ap2 && !/[:.]/.test(raw1) && !/[:.]/.test(raw2) && ((/^20\d{2}$/.test(raw1)) || (/^20\d{2}$/.test(raw2))));
              if (!looksLikeYearRange) {
                const st = parseFlexTime(raw1, ap1, ap2 || null, !ap1 && !ap2 && raw1.length <= 3 && !/^0/.test(raw1) && parseInt(raw1, 10) < 13);
                const endFallback = ap2 ? null : (ap1 || (st && st.h >= 12 && !/[:.]/.test(raw2) && raw2.length <= 3 && parseInt(raw2, 10) < 1300 ? 'pm' : null));
                const en = parseFlexTime(raw2, ap2, endFallback, false);
                if (st && en) rangeMatched = commitRange(st, en, rm[0], !!ap1);
              }
            }
          }

          if (!rangeMatched) {
            // 5a. Spoken human time phrases ("half past 3", "half 3", "quarter past 2", "quarter to 4", "3 o'clock", "midday", "midnight")
            const spokenHalf = lower.match(/\b(?:at\s+)?half\s+(?:past\s+)?(\d{1,2})\s*(am|pm)?\b/i);
            const spokenQPast = lower.match(/\b(?:at\s+)?quarter\s+past\s+(\d{1,2})\s*(am|pm)?\b/i);
            const spokenQTo = lower.match(/\b(?:at\s+)?quarter\s+to\s+(\d{1,2})\s*(am|pm)?\b/i);
            const spokenOclock = lower.match(/\b(?:at\s+)?(\d{1,2})\s*o'?clock\s*(am|pm)?\b/i);

            if (spokenHalf) {
              const t = parseFlexTime(`${spokenHalf[1]}:30`, spokenHalf[2] ? spokenHalf[2].toLowerCase() : null, null, !spokenHalf[2]);
              if (t) { setTimeFromHM(t.h, t.m); targetDate.setHours(t.h, t.m, 0, 0); dateDetected = true; stripMatch(new RegExp(escapeRegex(spokenHalf[0]), 'i')); }
            } else if (spokenQPast) {
              const t = parseFlexTime(`${spokenQPast[1]}:15`, spokenQPast[2] ? spokenQPast[2].toLowerCase() : null, null, !spokenQPast[2]);
              if (t) { setTimeFromHM(t.h, t.m); targetDate.setHours(t.h, t.m, 0, 0); dateDetected = true; stripMatch(new RegExp(escapeRegex(spokenQPast[0]), 'i')); }
            } else if (spokenQTo) {
              let hh = parseInt(spokenQTo[1], 10) - 1;
              if (hh <= 0) hh = 12;
              const t = parseFlexTime(`${hh}:45`, spokenQTo[2] ? spokenQTo[2].toLowerCase() : null, null, !spokenQTo[2]);
              if (t) { setTimeFromHM(t.h, t.m); targetDate.setHours(t.h, t.m, 0, 0); dateDetected = true; stripMatch(new RegExp(escapeRegex(spokenQTo[0]), 'i')); }
            } else if (spokenOclock) {
              const t = parseFlexTime(spokenOclock[1], spokenOclock[2] ? spokenOclock[2].toLowerCase() : null, null, !spokenOclock[2]);
              if (t) { setTimeFromHM(t.h, t.m); targetDate.setHours(t.h, t.m, 0, 0); dateDetected = true; stripMatch(new RegExp(escapeRegex(spokenOclock[0]), 'i')); }
            } else {
              // 5b. One or more AM/PM times (supports 3pm, 3:30pm, 330pm, 2.30pm, 930am)
              const allAmPm = [...lower.matchAll(/\b(?:at\s+|by\s+|before\s+|until\s+|around\s+|about\s+)?(\d{1,2}(?:[:.]\d{2})?|\d{3,4})\s*(am|pm)\b/gi)];
              if (allAmPm.length) {
                const nonUntil = allAmPm.filter(m => !/^until\b/i.test(m[0]));
                const untilTok = allAmPm.find(m => /^until\b/i.test(m[0]));
                if (nonUntil.length && untilTok) {
                  const st = parseFlexTime(nonUntil[0][1], nonUntil[0][2].toLowerCase(), null, false);
                  const en = parseFlexTime(untilTok[1], untilTok[2].toLowerCase(), null, false);
                  if (st && en) commitRange(st, en, untilTok[0], true) && stripMatch(new RegExp(escapeRegex(nonUntil[0][0]), 'i'));
                } else {
                  allAmPm.forEach(m => {
                    const t = parseFlexTime(m[1], m[2].toLowerCase(), null, false);
                    if (t) setTimeFromHM(t.h, t.m);
                  });
                  if (reminderTimes.length) {
                    const [fh, fm] = reminderTimes[0].split(':').map(Number);
                    targetDate.setHours(fh, fm, 0, 0);
                    dateDetected = true;
                    stripMatch(/\b(?:at\s+|by\s+|before\s+|around\s+|about\s+)?(?:\d{1,2}(?:[:.]\d{2})?|\d{3,4})\s*(?:am|pm)(?:\s+and\s+(?:at\s+)?(?:\d{1,2}(?:[:.]\d{2})?|\d{3,4})\s*(?:am|pm))?\b/gi);
                  }
                }
              } else {
                // 5c. 24-hour with colon/dot (14:30, 14.30, 09:15)
                const h24 = lower.match(/\b(?:at\s+|by\s+|around\s+|about\s+)?([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
                // 5d. Colonless 3-4 digit times ("at 1530", "at 0930", "at 330", or bare "tomorrow 1530" / "friday 0930" / "tonight 2030")
                const h24At = !h24 ? lower.match(/\b(?:at|by|before|until)\s+([01]?\d|2[0-3])([0-5]\d)\b/) : null;
                const h24Bare = (!h24 && !h24At) ? lower.match(/\b([01]\d|2[0-3])([0-5]\d)\b/) : null;
                // Guard bare 4-digit years 2020..2039 unless preceded by at/by/until (h24At handles those!)
                const bareValid = h24Bare && !(/^20[23]\d$/.test(h24Bare[0]) && !isEveningHint);

                if (h24) {
                  // "15:30" / "03:30" are unambiguous. "3:30" is not: read it like
                  // a bare "3" (1-6 means afternoon, evening words mean pm).
                  const ambiguous = !/^0/.test(h24[1]) && parseInt(h24[1], 10) >= 1 && parseInt(h24[1], 10) <= 12;
                  const t = parseFlexTime(`${h24[1]}:${h24[2]}`, null, null, ambiguous);
                  const h = t ? t.h : parseInt(h24[1], 10), min = t ? t.m : parseInt(h24[2], 10);
                  setTimeFromHM(h, min); targetDate.setHours(h, min, 0, 0); dateDetected = true;
                  stripMatch(new RegExp(escapeRegex(h24[0]), 'i'));
                  if (ambiguous && isEveningHint) stripMatch(/\b(?:tonight|this\s+evening)\b/i);
                } else if (h24At) {
                  const t = parseFlexTime(h24At[1] + h24At[2], null, null, parseInt(h24At[1], 10) >= 1 && parseInt(h24At[1], 10) <= 6 && !/^0/.test(h24At[1]));
                  if (t) { setTimeFromHM(t.h, t.m); targetDate.setHours(t.h, t.m, 0, 0); dateDetected = true; stripMatch(new RegExp(escapeRegex(h24At[0]), 'i')); }
                } else if (bareValid && (dateDetected || isEveningHint || parseInt(h24Bare[1], 10) >= 13)) {
                  const t = parseFlexTime(h24Bare[1] + h24Bare[2], null, null, false);
                  if (t) { setTimeFromHM(t.h, t.m); targetDate.setHours(t.h, t.m, 0, 0); dateDetected = true; stripMatch(new RegExp(escapeRegex(h24Bare[0]), 'i')); }
                } else {
                  let bareAt = (dateDetected || isEveningHint) ? lower.match(/\bat\s+(\d{1,2})\b/) : null;
                  if (!bareAt) {
                    // No day given ("pick up kids at 5"): only for a plan or something done.
                    const alone = lower.match(new RegExp(`\\bat\\s+(\\d{1,2})(?=${AFTER_CLOCK})`));
                    if (alone && !NOT_CLOCK_BEFORE.test(lower.slice(0, alone.index))
                      && (isPastTense || composer.mode === 'todo' || ACTION_VERBS.test(words) || TODO_ANYWHERE_RE.test(words) || MEETING_RE.test(words))) bareAt = alone;
                  }
                  if (bareAt && parseInt(bareAt[1], 10) >= 1 && parseInt(bareAt[1], 10) <= 12) {
                    const t = parseFlexTime(bareAt[1], null, null, true);
                    if (t) {
                      setTimeFromHM(t.h, t.m); targetDate.setHours(t.h, t.m, 0, 0); dateDetected = true;
                      stripMatch(new RegExp(escapeRegex(bareAt[0]), 'i'));
                      stripMatch(isMorningHint ? /\b(?:in\s+the|this)\s+morning\b/i : /\b(?:tonight|this\s+evening|evening|night)\b/i);
                    }
                  } else {
                    const dh = (typeof db !== 'undefined' && db.settings && db.settings.dayHours) ? db.settings.dayHours : { morning: '09:00', afternoon: '15:00', evening: '18:00' };
                    const [mh, mm] = (dh.morning || '09:00').split(':').map(Number);
                    const [ah, am] = (dh.afternoon || '15:00').split(':').map(Number);
                    const [eh, em] = (dh.evening || '18:00').split(':').map(Number);
                    const todMap = [
                      [/\bthis\s+morning\b/i, mh, mm],
                      [/\bthis\s+afternoon\b/i, ah, am],
                      [/\bthis\s+evening\b/i, eh, em],
                      [/\btonight\b/i, 20, 0],
                      [/\b(?:at\s+)?(?:noon|midday)\b/i, 12, 0],
                      [/\b(?:at\s+)?midnight\b/i, 0, 0],
                      [/\bmorning\b/i, mh, mm],
                      [/\bafternoon\b/i, ah, am],
                      [/\bevening\b/i, eh, em],
                      [/\bnight\b/i, 20, 0]
                    ];
                    if (partOfDay) {
                      const [h, min] = { morning: [mh, mm], afternoon: [ah, am], evening: [eh, em], night: [20, 0] }[partOfDay];
                      setTimeFromHM(h, min);
                      targetDate.setHours(h, min, 0, 0);
                    } else for (const [re, h, min] of todMap) {
                      if (re.test(lower)) {
                        setTimeFromHM(h, min);
                        targetDate.setHours(h, min, 0, 0);
                        dateDetected = true;
                        stripMatch(re);
                        break;
                      }
                    }
                  }
                }
              }
            }
          }
        }

        // A plan with a time but no day: the next time the clock says so.
        const ahead = Math.floor(now.getTime() / 60000) * 60000 - 1; // this very minute still counts as today
        if (partSetsDate) {
          if (targetDate.getTime() <= ahead) targetDate.setDate(targetDate.getDate() + 1);
        } else if (hasTime && !dateWasExplicitBeforeTime && !isPastTense && repeat === 'none' && !composer.manualDateISO
          && !composer.manualHasTime && !composer.reminderTimes.length && targetDate.getTime() <= ahead && targetDate.toDateString() === now.toDateString()
          && composer.mode !== 'log' && (composer.mode === 'todo' || ACTION_VERBS.test(words) || ACTION_VERBS.test(cleanText.trim()) || TODO_ANYWHERE_RE.test(words))) {
          if (/\btonight\b/.test(lower)) {
            const soon = new Date(now.getTime() + 3600000); // "tonight", said late in the evening
            soon.setMinutes(Math.round(soon.getMinutes() / 5) * 5, 0, 0);
            if (soon.toDateString() === now.toDateString()) {
              targetDate = soon; reminderTimes = []; setTimeFromHM(soon.getHours(), soon.getMinutes());
            }
          } else if (!/\bthis\s+(?:morning|afternoon|evening)\b/.test(lower)) {
            targetDate.setDate(targetDate.getDate() + 1);
          }
        }

        // 5B. Explicit Inline Durations ("for 45m", "for 1h 30m", "for 1.5 hours", "duration 45m", "45 minute duration", "(45m)", "for half an hour")
        if (!durationMinutes) {
          const durPatterns = [
            // for / duration: Xh Ym
            { re: /\b(?:for|duration:?|lasting|lasts)\s+(\d+)\s*(?:hours?|hrs?|h)\s*(?:and\s*)?(\d+)\s*(?:minutes?|mins?|m)\b/i, calc: m => parseInt(m[1], 10) * 60 + parseInt(m[2], 10) },
            // for / duration: half an hour / an hour
            { re: /\b(?:for|duration:?|lasting)\s+(?:a\s+)?half\s+(?:an\s+)?hour\b/i, calc: () => 30 },
            { re: /\b(?:for|duration:?|lasting)\s+(?:an|1)\s+hour\s+and\s+(?:a\s+)?half\b/i, calc: () => 90 },
            { re: /\b(?:for|duration:?|lasting)\s+an\s+hour\b/i, calc: () => 60 },
            // for / duration: X.Y hours / Nh
            { re: /\b(?:for|duration:?|lasting|lasts)\s+(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/i, calc: m => Math.round(parseFloat(m[1]) * 60) },
            // for / duration: Nm / N minutes
            { re: /\b(?:for|duration:?|lasting|lasts)\s+(\d+)\s*(?:minutes?|mins?|m)\b/i, calc: m => parseInt(m[1], 10) },
            // "45 minute duration" / "2 hour duration"
            { re: /\b(\d+)\s*(?:minutes?|mins?|m)\s+duration\b/i, calc: m => parseInt(m[1], 10) },
            { re: /\b(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\s+duration\b/i, calc: m => Math.round(parseFloat(m[1]) * 60) },
            // parenthetical "(1h 30m)", "(45m)", "(2h)"
            { re: /\(\s*(\d+)\s*h(?:ours?|rs?)?\s*(\d+)\s*m(?:in(?:utes?|s)?)?\s*\)/i, calc: m => parseInt(m[1], 10) * 60 + parseInt(m[2], 10) },
            { re: /\(\s*(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?\s*\)/i, calc: m => Math.round(parseFloat(m[1]) * 60) },
            { re: /\(\s*(\d+)\s*m(?:in(?:utes?|s)?)?\s*\)/i, calc: m => parseInt(m[1], 10) }
          ];
          for (const pat of durPatterns) {
            const dm = lower.match(pat.re);
            if (dm) {
              const mins = pat.calc(dm);
              if (mins > 0 && mins <= 1440) {
                durationMinutes = mins;
                stripMatch(new RegExp(escapeRegex(dm[0]), 'i'));
                break;
              }
            }
          }
        }

        // Nothing to be early for: read the sentence again without that rule.
        if (lead && !dateDetected && !hasTime) return parseEntryText(rawText, { ...composer, noLead: true });

        if (composer.repeatSet) {
          repeat = composer.repeat || 'none';
          repeatDays = [...(composer.repeatDays || [])];
          repeatMonthDays = [...(composer.repeatMonthDays || [])];
          repeatInterval = composer.repeatInterval || 1;
          repeatByDay = composer.repeatByDay || null;
          repeatCount = composer.repeatCount || null;
          repeatUntil = composer.repeatUntil || null;
          repeatExcludeDays = [...(composer.repeatExcludeDays || [])];
          // No date anywhere: start on the first chosen weekday, today included.
          const onDays = repeat === 'weekly' ? repeatDays : repeat === 'weekdays' ? [1, 2, 3, 4, 5] : repeat === 'weekends' ? [0, 6] : [];
          if (!dateDetected && onDays.length) {
            let guard = 0;
            while (!onDays.includes(targetDate.getDay()) && guard < 7) { targetDate.setDate(targetDate.getDate() + 1); guard++; }
            if (guard > 0 && !hasTime) targetDate.setHours(9, 0, 0, 0);
          }
        }

        // If user wrote a past-tense entry with a time but NO explicit date, roll back 1 day if it lands in the future
        if (isPastTense && !dateWasExplicitBeforeTime && hasTime && repeat === 'none' && !composer.manualDateISO) {
          isPastExplicit = true;
          if (targetDate.getTime() > now.getTime() + 5 * 60 * 1000) {
            targetDate.setDate(targetDate.getDate() - 1);
          }
        }

        // Skip excluded weekdays on initial recurring date
        if (repeat !== 'none' && repeatExcludeDays.length > 0 && !composer.manualDateISO) {
          let guard = 0;
          while (repeatExcludeDays.includes(targetDate.getDay()) && guard < 7) {
            targetDate.setDate(targetDate.getDate() + 1);
            guard++;
          }
        }

        // "Date only" was chosen: the times the text had then don't count. One typed later does.
        if (composer.noTime && hasTime && !composer.manualHasTime && reminderTimes.every(t => composer.noTime.includes(t))) {
          hasTime = false;
          reminderTimes = [];
          if (dayInText || composer.manualDateISO || repeat !== 'none') targetDate.setHours(9, 0, 0, 0);
          else { dateDetected = false; targetDate = new Date(now); } // only the time had given a day
        }

        // Clean up leading STT/conversational openers, "Remind me to ", "Remember to ", dangling prepositions & stray punctuation
        cleanText = cleanText
          .replace(STT_OPENER_RE, '')
          .replace(/^\s*(?:remind\s+me\s+to|remember\s+to|don'?t\s+forget\s+to)\s+/i, '')
          .replace(/\b(?:on|at|by|from|for|around|about|duration:?)\s+(?=#|$)/gi, ' ')
          .replace(/\s+/g, ' ')
          .replace(/^[\s,.:;\-]+|[\s,.\-]+$/g, '');
        // The date was part of the sentence ("Yesterday was hard"): keep it all.
        if ((/^(?:['’]s|was|is|were|are|had|has|felt|feels|flew|of|or|but)\b/i.test(cleanText) && !text.toLowerCase().startsWith(cleanText.slice(0, 3).toLowerCase()))
          || /\b(?:the|an?|my|our|his|her|their|every|each|of|or|moved\s+to|pushed\s+to)$|\b(?:the|a|my)\s+(?:was|is|were|felt)\b/i.test(cleanText)) cleanText = text;
        if (cleanText) cleanText = cleanText.charAt(0).toUpperCase() + cleanText.slice(1);
        else cleanText = text;
      }

      const isFuture = isPastExplicit && repeat === 'none'
        ? false
        : (targetDate.getTime() > now.getTime() + (composer.mode === 'log' ? 5 * 60 * 1000 : 0) || repeat !== 'none');

      let type = composer.mode;
      if (type === 'auto') type = classifyEntryType(words, { dateDetected, hasTime, isFuture });
      // Auto decided this is a note: read it again as one (nothing is parsed).
      if (type === 'notes' && !isNote) return parseEntryText(rawText, { ...composer, mode: 'notes' });

      if (dateDetected || hasTime || repeat !== 'none' || durationMinutes) {
        recordMatches(/^(?:(?:hey|okay|ok)\s+alden[,:\s]+|(?:um|uh)[,\s]+|note\s+to\s+self[,:\s]+)*(?:remind\s+me\s+to|remember\s+to|don'?t\s+forget\s+to)\s+/i);
      }

      // Merge overlapping or adjacent matched token ranges for live highlighting
      const sortedRanges = matchedRanges
        .filter(r => r.end > r.start)
        .sort((a, b) => a.start - b.start || a.end - b.end);
      const mergedRanges = [];
      for (const r of sortedRanges) {
        const last = mergedRanges[mergedRanges.length - 1];
        if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
        else mergedRanges.push({ start: r.start, end: r.end });
      }
      // Ranges were found in the trimmed text: shift them to rawText.
      const lead = rawText.length - rawText.trimStart().length;
      if (lead) mergedRanges.forEach(r => { r.start += lead; r.end += lead; });

      // A log can have a date to come when it was chosen, or when it is clearly an
      // event. What repeats is always a to-do: its next date is set by finishing it.
      if (isFuture && type !== 'notes') {
        const event = repeat === 'none' && (composer.mode === 'log' || (composer.mode === 'auto' && looksLikeEvent(words, cleanText)));
        type = event ? 'log' : 'todo';
      }

      return {
        type,
        cleanText,
        matchedRanges: mergedRanges,
        timestamp: targetDate.toISOString(),
        hasTime: hasTime,
        isFuture: isFuture && type !== 'notes',
        dateDetected: dateDetected || hasTime,
        dayInText,
        repeat,
        repeatDays,
        repeatMonthDays,
        repeatInterval,
        repeatByDay,
        repeatCount,
        repeatUntil,
        repeatExcludeDays,
        durationMinutes,
        reminderTimes,
        remindBefore: dateDetected || hasTime ? remindBefore : null
      };
    }

