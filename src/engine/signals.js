// Deterministic reading of ONE customer message: what kind of turn is this?
//
// Pure code: no database, no AI, no network, no state. The engine combines these signals with the
// conversation state to decide what to say. Everything here is a heuristic over English (with a few
// Spanish greetings/thanks); it is tested with positive AND false-positive cases but it is NOT a
// language model and will miss unusual phrasing (docs/KNOWN_ISSUES.md KI-46).
//
// Bias: the costly mistakes differ by signal.
//   - frustration / handoff: a missed signal leaves an upset customer talking to a bot, a false one adds an
//     unnecessary "person at the business" flag. So bot-directed anger is "strong", bare swearing is only "mild"
//     (people swear at faucets, not at the assistant).
//   - status / dispatch / booking asks: a missed one risks an invented promise, so these are broad.

const MAX = 600; // signals only need the start of a message (the engine caps messages at 1200)

const clean = (raw) => String(raw ?? "").slice(0, MAX).normalize("NFC").replace(/[‘’ʼ]/g, "'").replace(/\s+/g, " ").trim();

const GREETING = /^(?:hi+|hello+|hey+|hiya|howdy|yo|good (?:morning|afternoon|evening)|hola+|buen d[ií]a|buenos d[ií]as|qu[eé] tal|saludos|buenas(?: (?:tardes|dias|días|noches))?)(?: (?:there|team|guys|everyone|all|friend))?[!.,? ]*$/i;
const THANKS = /^(?:(?:ok(?:ay)?|great|perfect|cool)[, ]+)?(?:thanks|thank you|thank u|thx|ty|cheers|(?:muchas |mil |muchisimas |muchísimas )?gracias|much appreciated|i appreciate it|appreciate it)(?:[, ]+(?:so much|a lot|very much|again|anyway|though))?(?:[, ]+(?:bye|goodbye))?[!. ]*$/i;
const ACK = /^(?:ok(?:ay)?|k+|alright|all right|sure|fine|got it|i see|understood|cool|great|good|yep|yeah|yes|yup|uh huh|mhm|no|nope|nah|hmm+|um+|uh+|idk|i don'?t know|dunno|maybe|lol|haha|bye|goodbye|y|n|s[ií]|claro|dale|vale|listo|aj[aá]|entendido|de acuerdo|est[aá] bien|bueno|enterado)[.!, ]*$/i;
const YES = /^(?:yes|yeah|yep|yup|yea|sure|ok(?:ay)?|please|please do|yes please|y|i do|sounds good|that would be (?:great|good|fine)|go ahead|do it|s[ií]|s[ií] por favor|claro|claro que s[ií]|por favor|dale|de acuerdo|est[aá] bien|adelante|bueno|vale)[.!, ]*$/i;
const NO = /^(?:no|nope|nah|n|no thanks|no thank you|not now|not really|i don'?t|don'?t|no gracias|ahorita no|ahora no|todav[ií]a no|no quiero|nel|mejor no)[.!, ]*$/i;

const FRUSTRATION_STRONG = [
  /\b(?:you(?: people| guys| all)?(?:'re| are)|this (?:is|chat is|bot is|thing is)|that(?:'s| is)) (?:so |really |completely |totally |just )?(?:useless|stupid|dumb|worthless|pointless|ridiculous|a joke|garbage|terrible|awful|horrible|trash)\b/,
  /\b(?:useless|worthless|stupid|dumb|idiotic|pathetic) (?:bot|chat|chatbot|assistant|robot|machine|thing|service|ai)\b/,
  /\byou(?:'re| are) not (?:listening|helping|understanding|helpful|getting it)\b|\b(?:are|were) you (?:even |actually )?listening\b|\bnot listening to me\b/,
  /\bwaste of (?:my )?time\b|\bthis is (?:a )?(?:joke|ridiculous|unacceptable|insane|absurd)\b|\bi give up\b|\bgive up\b|\bforget it\b|\bscrew (?:this|you)\b|\bfed up\b|\bsick of (?:this|you|it|talking)\b|\bworst (?:chat|bot|service|experience|company)\b|\bunacceptable\b/,
  /\b(?:fuck(?:ing)? (?:you|this|bot|chat)|wtf|stfu|bullshit|piss(?:ed)? off)\b/,
  // Spanish
  /\b(?:eres|son|esto es|este chat es|este bot es|esto est[aá]) (?:muy |tan |s[uú]per |completamente )?(?:in[uú]til(?:es)?|est[uú]pid[oa]s?|tont[oa]s?|basura|un desastre|p[eé]sim[oa]|horrible|una burla|un chiste|terrible)(?![\p{L}])/u,
  /\b(?:no sirves?|no sirven|p[eé]rdida de tiempo|no me escuch(?:as|an)|no me entiend(?:es|en)|ya me cans[eé]|estoy harto|estoy harta|me desespera|inaceptable|ya basta|qu[eé] asco|carajo|mierda)(?![\p{L}])/u,
];
const FRUSTRATION_MILD = [
  /\b(?:i|i've|i have|we|we've)(?: already| just)? (?:told|said|gave|sent|typed|wrote|provided|answered) (?:you|that|this|it|them)?\b/,
  /\bwhy (?:do|are) you (?:keep|keep on|have to keep) (?:asking|repeating)\b|\bstop (?:asking|repeating)\b|\bkeep (?:asking|repeating)\b|\bsame question\b|\byou (?:already )?asked (?:me )?(?:that|this)\b|\bover and over\b/,
  /\b(?:this|that|it) (?:isn'?t|is not|doesn'?t|does not) help(?:ing)?\b|\bthis (?:chat |bot )?(?:isn'?t|is not|doesn'?t) work\b|\bnot (?:very )?helpful\b|\bdoesn'?t help\b|\bnot what i (?:asked|said|meant|wanted)\b|\byou (?:don'?t|do not) (?:understand|get it|get what)\b|\bwhatever\b/,
  /\b(?:annoying|annoyed|frustrat\w*|irritat\w*|ugh+|seriously|come on|ridiculous|unbelievable|exhausting)\b/,
  /\b(?:damn|dammit|goddamn|crap|shit|ffs|jeez)\b/,
  /[!?]{3,}/,
  /\bya (?:te|le|les) (?:dije|di|mand[eé]|envi[eé]|escrib[ií])(?![\p{L}])/u,
  /\bpor qu[eé] (?:me )?(?:pregunta|preguntas|siguen? preguntando|sigues preguntando) (?:lo mismo|eso|otra vez)(?![\p{L}])|\bsiempre (?:lo )?mismo\b/u,
  /\b(?:no me ayudas?|no me ayudan|no ayuda|no es lo que (?:dije|pregunt[eé])|no entiendes|no entienden|qu[eé] fastidio|qu[eé] molesto|ay no)(?![\p{L}])/u,
];

const CONFUSION = [
  /\bwhat do you mean\b|\bwhat does that mean\b|\bi (?:don'?t|do not) (?:understand|get (?:it|what)|know what you(?:'re| are) (?:asking|saying))\b|\bi'?m (?:confused|lost)\b|\bi am (?:confused|lost)\b|\bconfus\w+\b/,
  /\b(?:can|could|would) you (?:explain|clarify|rephrase|say that (?:again|differently))\b|\bwhat(?:'s| is) (?:that|this|it|the \w+|my \w+) for\b|\bwhat for\b|\bhuh\b/,
  /\bwhy (?:do|would|did) you (?:need|want|ask)\b|\bwhy (?:is|are) (?:that|this|it) (?:needed|necessary|required)\b|\bwhy (?:do )?you need (?:that|this|it|my)\b/,
];
const CONFUSION_ES = [
  /\b(?:no entiendo|no comprendo|qu[eé] quiere[s]? decir|no s[eé] qu[eé] (?:me )?(?:dice|dices|pregunta|preguntas)|estoy confundid[oa]|me perd[ií])(?![\p{L}])/u,
  /\b(?:puedes|puede|podr[ií]as|podr[ií]a) (?:explicar|aclarar|repetir)(?![\p{L}])/u,
];
const WHY_ASKED_ES = /\bpor qu[eé] (?:necesit(?:as|a)|quier(?:es|e)|pid(?:es|e)|me (?:pregunta|preguntas))\b|\bpara qu[eé] (?:lo |la )?(?:necesit(?:as|a)|quier(?:es|e)|sirve)\b|^[¿]?para qu[eé][?]*$/u;
const WHY_ASKED = /\bwhy (?:do|would|did) you (?:need|want|ask)\b|\bwhy (?:is|are) (?:that|this|it) (?:needed|necessary|required)\b|\bwhat(?:'s| is) (?:that|this|it|the \w+|my \w+) for\b|\bwhat for\b/;

const STATUS = [
  /\b(?:when|what time)\b[^?.!]{0,40}\b(?:arrive|get here|come|coming|be here|show up|stop by|call me|call back|respond|reply|hear back|get back to me)\b/,
  /\bhow (?:soon|fast|quickly|long)\b[^?.!]{0,40}\b(?:get here|arrive|come|be here|respond|call|reply|take to (?:get|arrive|respond|call))\b/,
  /\b(?:is|are) (?:someone|somebody|anyone|anybody|a (?:plumber|tech\w*)|the (?:plumber|tech\w*|team|crew)) (?:coming|on (?:the|their|his|her) way|on way|headed|dispatched|going to come)\b/,
  /\b(?:did|has|have|will) (?:you|anyone|someone|somebody|the (?:team|business|plumber|owner)) (?:send|sent|dispatch\w*|notif\w*|get my|got my|receive\w*|see my|call\w*|respond\w*|contact\w*|come|arrive)\b/,
  /\b(?:status|update)\b[^?.!]{0,30}\b(?:request|lead|inquiry|call|order|ticket|appointment|visit|message)\b|\bany (?:update|news)\b|\bhas (?:anyone|somebody) (?:called|responded|replied)\b/,
];
const DISPATCH = /\b(?:send|dispatch|get|need|want)\s+(?:a |an |the |some )?(?:plumber|tech\w*|someone|somebody|crew|team|help)\s*(?:out|over|here|now|asap|today|right now|immediately|to (?:my|the) (?:house|home|place|address))\b|\bsend (?:a |someone |somebody )?(?:out|over)\b|\bcome out (?:now|today|tonight|right now|asap)\b/;
const STATUS_ES = [
  /\bcu[aá]ndo (?:llega|llegan|viene|vienen|vendr[aá]n?|me (?:llaman|llama|contestan|responden|van a llamar)|van a (?:llegar|venir|llamar))/u,
  /\ba qu[eé] hora (?:llega|llegan|viene|vienen|vendr[aá]n?)/u,
  /\bya (?:viene|vienen|sali[oó]|va en camino|van en camino|est[aá] en camino)\b/u,
  /\bcu[aá]nto (?:tardan?|demoran?|tarda)\b/u,
  /\b(?:ya )?(?:me )?(?:llamaron|respondieron|contestaron)\b|\balguien (?:viene|va a venir|me va a llamar)\b/u,
];
const DISPATCH_ES = /\b(?:manden?|mande|env[ií]en?|env[ií]e|necesito|quiero|que venga(?:n)?|vengan|venga)\s+(?:a\s+)?(?:un |una |alg[uú]n |el )?(?:plomero|t[eé]cnico|alguien|persona|ayuda)\s+(?:ya|ahora|hoy|ahorita|urgente|ahora mismo|inmediatamente|aqu[ií]|a (?:mi|la) (?:casa|propiedad|direcci[oó]n))(?![\p{L}])/u;
const BOOKING_ES = /\b(?:agendar|agenden|agende|programar|programen|reservar|apartar)\b[^.?!]{0,25}\b(?:cita|visita|servicio|hora)\b|\bquiero (?:una )?cita\b|\bpuedo (?:agendar|programar)\b/u;
const CHANGE_ES = /\b(?:cancelar|reprogramar|cambiar|confirmar|mover)\s+(?:mi|la|nuestra)\s+(?:cita|visita|reservaci[oó]n|solicitud|servicio)(?![\p{L}])/u;
const IDENTITY_ES = /\b(?:eres|es usted|son|hablo con|estoy hablando con) (?:una? )?(?:persona|humano|humana|robot|bot|ia|m[aá]quina|computadora|real)(?![\p{L}])|\bhay alguien (?:ah[ií]|real)(?![\p{L}])|\beres (?:de verdad|real)(?![\p{L}])/u;
const RESET_ES = /\b(?:empezar de nuevo|volver a empezar|desde el principio|empecemos de nuevo|borrar todo|reiniciar)\b/u;
const ABANDON_ES = [/\b(?:olv[ií]dalo|olvidalo|olv[ií]delo|no importa|d[eé]jalo|ya no (?:necesito|quiero)|cancelar (?:todo|esto|eso)|d[eé]jame en paz|no quiero ayuda)(?![\p{L}])/u, /^(?:adi[oó]s|chao|hasta luego)[.! ]*$/u, /^(?:eso es todo|nada m[aá]s|ya termin[eé]|ya llamar[eé])/u];
const CORRECTION_ES = /\b(?:en realidad|quise decir|correcci[oó]n|me equivoqu[eé]|me confund[ií]|est[aá] mal|perd[oó]n,? (?:es|era|quise)|(?:cambiar|corregir|actualizar) (?:mi|el) (?:tel[eé]fono|n[uú]mero|nombre|c[oó]digo|correo|direcci[oó]n)|no es (?:mi|el) (?:tel[eé]fono|n[uú]mero|nombre|c[oó]digo|correo|direcci[oó]n))(?![\p{L}])/u;
const WRONG_VALUE_ES = /\b(?:tel[eé]fono|n[uú]mero|c[oó]digo|correo|nombre) (?:equivocado|incorrecto|mal)(?![\p{L}])|\bese no es (?:mi|el) (?:tel[eé]fono|n[uú]mero|nombre|c[oó]digo|correo)(?![\p{L}])/u;
const SKIP_ES = /\b(?:omitir|omite|prefiero no|no quiero (?:dar|decir|compartir|proporcionar|darlo|dec[ií]rselo)|no gracias|no me siento c[oó]modo|no voy a (?:dar|decir)|no se lo voy a dar|no es asunto|mejor no|no lo (?:voy a )?(?:doy|digo|dir[eé])|no comparto|paso)(?![\p{L}])/u;
const DONT_KNOW_ES = /\b(?:no s[eé]|no sabr[ií]a|ni idea|no estoy segur[oa]|no tengo idea|no lo s[eé])(?![\p{L}])|^(?:no se|quiz[aá]s?|tal vez)[.!, ]*$/u;
const SUMMARY_ES = /\bqu[eé] (?:tienes|tiene|has|ha|han) (?:anotado|registrado|guardado|apuntado)\b|\bqu[eé] (?:te|le) (?:dije|di)\b|\bl[eé]eme (?:lo|todo)\b|\bresumen\b|\bqu[eé] datos (?:tienes|tiene)\b/u;
const WH_START_ES = /^[¿]?(?:qu[eé]|c[oó]mo|cu[aá]ndo|d[oó]nde|por qu[eé]|cu[aá]l(?:es)?|cu[aá]nto|cu[aá]ntos?|qui[eé]n|pueden?|podr[ií]an?|hay|tienen?|atienden?|trabajan?|hacen|cobran|hace)\b/u;
const ALREADY_TOLD_ES = /\bya (?:te|le|les) (?:dije|di|mand[eé]|envi[eé])\b|\bya lo (?:dije|di|mand[eé])\b/u;
const FALSE_ALARM_ES = /\b(?:falsa alarma|ya (?:par[oó]|se arregl[oó])|todo (?:est[aá] )?bien ahora)(?![\p{L}])/u;
const BOOKING = /\b(?:book|schedule|set up|make|reserve|get)\s+(?:me\s+)?(?:an?\s+)?(?:appointment|visit|time|slot|booking)\b|\bcan i (?:book|schedule)\b|\bbook (?:me|us|a)\b/;
const CHANGE = /\b(?:cancel|reschedule|change|confirm|move|verify)\s+(?:my|the|our)\s+(?:appointment|visit|booking|request|service|reservation)\b/;

const IDENTITY = [
  /\b(?:are|r) (?:you|u) (?:a |an |really |actually )?(?:real |live |actual )?(?:person|human|bot|robot|ai|chatbot|machine|automated|computer|program)\b/,
  /\bam i (?:talking|speaking|chatting|typing) (?:to|with) (?:a |an )?(?:real |live |actual )?(?:person|human|bot|robot|ai|machine|computer)\b/,
  /\bis this (?:a |an )?(?:real |live |actual )?(?:person|human|bot|robot|ai|automated|chatbot|machine)\b|\bis (?:anyone|somebody) (?:there|real)\b/,
];

const RESET = /\b(?:start over|start again|begin again|from the beginning|scratch that|clear (?:this|everything|it all)|(?:reset|restart) (?:this|the chat|our chat|this chat|everything|it all|the conversation))\b|^(?:reset|restart)[.! ]*$/;
const ABANDON_ANYWHERE = /\b(?:never ?mind|nvm|cancel (?:this|that|it|everything)|forget (?:it|this|that)|leave me alone|don'?t (?:need|want) (?:help|this|anything|it)|no longer need)\b/;
// Soft endings only count as "I'm leaving" when they are most of the message ("nothing else works" is a description).
const ABANDON_SHORT = /^(?:(?:ok(?:ay)?|no|nope|nah|thanks|thank you)[, ]+)?(?:i(?:'ll| will) (?:just )?(?:call|go elsewhere|find someone else|figure it out)\b|that'?s all|that is all|nothing else|i'?m done|no that'?s all)/;
const ABANDON = [ABANDON_ANYWHERE, /^(?:stop|quit|exit|bye|goodbye)[.! ]*$/];
const FALSE_ALARM = /\b(?:false alarm|(?:it|that)(?:'s| is| was) (?:nothing|fine|ok(?:ay)?|okay now|a false)|(?:all|everything)(?: is| seems)? (?:good|fine|ok(?:ay)?) now|(?:it )?stopped (?:now|already|on its own)|resolved (?:itself|now)|went away|turned it off|shut (?:it|the (?:water|gas|valve|main))(?: off)?|(?:no longer|not) (?:leaking|smelling))\b/;

const CORRECTION = /\b(?:actually|i meant|i mean|correction|oops|typo|let me (?:correct|fix)|that'?s (?:not right|wrong|not correct|incorrect)|(?:that|it) was (?:wrong|a typo)|(?:not|isn'?t) (?:my|the) (?:phone|number|name|zip|address|email)|wrong (?:phone|number|name|zip|email)|(?:change|update|fix) (?:my|the) (?:phone|number|name|zip|email|address|issue|problem)|my (?:phone|number|name|zip|email) (?:is|should be) (?:actually|really|now)|sorry,? (?:it'?s|its|my|that))\b|^no[,.! ]+(?:it'?s|its|my|the|that'?s|that is)\b|^wait\b/;
const WRONG_VALUE = /\b(?:wrong|incorrect|not (?:my|the)|typo) (?:phone|number|zip|email|name)\b|\b(?:phone|number|zip|email|name) (?:is|was) (?:wrong|incorrect|a typo)\b|\bthat'?s not (?:my|the) (?:phone|number|zip|email|name)\b/;

const SKIP = /\b(?:skip(?: it| that| this| that one)?|pass|rather not|prefer not|don'?t want to (?:give|share|say|provide|answer)|not comfortable|not giving|won'?t give|refuse to|no thanks|i won'?t|none of your business|prefer to keep (?:it|that) private|decline|not sharing)\b/;
const DONT_KNOW = /\b(?:i don'?t know|dunno|not sure|no idea|idk|unsure|can'?t say|can'?t tell)\b/;

const SUMMARY = /\bwhat (?:do you|have you|did you) (?:have|got|record(?:ed)?|saved?|collect(?:ed)?)\b|\bwhat did i (?:tell|say|give)\b|\b(?:do you|did you) (?:have|get|catch|save|record) my\b|\bread (?:it |that |everything )?back\b|\bsummar\w+\b|\bwhat(?:'s| is) on file\b/;

const WH_START = /^(?:who|what|when|where|why|how|do|does|did|can|could|would|will|is|are|am|should|may)\b/;

/** Letters only, lowercased, for comparing "did the customer just repeat themselves". */
export const fingerprint = (raw) => clean(raw).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function isAllCapsShout(t) {
  const words = t.split(" ").filter((w) => /^[A-Z]{3,}[!?.,]*$/.test(w));
  const letters = t.replace(/[^A-Za-z]/g, "");
  return words.length >= 3 && letters.length >= 12 && letters === letters.toUpperCase();
}

function isNoise(t) {
  if (!/[\p{L}\p{N}]/u.test(t)) return true; // punctuation or emoji only
  if (/^(.)\1{5,}$/u.test(t.replace(/\s+/g, ""))) return true; // "aaaaaaaa"
  const tokens = t.split(" ");
  if (tokens.length === 1 && /^[\p{L}]{5,}$/u.test(t) && /(?:asd|sdf|dfg|fgh|ghj|hjk|jkl|qwe|wer|ert|zxc|xcv|cvb|vbn)/i.test(t)) return true; // keyboard mashing
  return tokens.length === 1 && /^[\p{L}]{6,}$/u.test(t) && !/[aeiouyáéíóúü]/i.test(t); // "bcdfghjk"
}

/**
 * @param {string} raw one normalized customer message
 * @returns {object} flags (all booleans unless noted)
 */
export function analyze(raw) {
  const t = clean(raw);
  const lower = t.toLowerCase();
  const words = t.split(" ").filter(Boolean);
  const strong = FRUSTRATION_STRONG.filter((r) => r.test(lower)).length;
  let mild = FRUSTRATION_MILD.filter((r) => r.test(lower)).length;
  if (isAllCapsShout(t)) mild += 1;
  const frustration = strong > 0 ? 2 : mild >= 2 ? 2 : mild === 1 ? 1 : 0; // 0 none, 1 mild, 2 strong

  const status = STATUS.some((r) => r.test(lower)) || STATUS_ES.some((r) => r.test(lower));
  const dispatch = DISPATCH.test(lower) || DISPATCH_ES.test(lower);
  const booking = BOOKING.test(lower) || BOOKING_ES.test(lower);
  const change = CHANGE.test(lower) || CHANGE_ES.test(lower);

  return {
    wordCount: words.length,
    greeting: GREETING.test(lower),
    thanks: THANKS.test(lower),
    ack: ACK.test(lower),
    yes: YES.test(lower),
    no: NO.test(lower),
    frustration,
    angry: strong > 0,
    alreadyTold: /\b(?:i|we)(?: already| just)? (?:told|said|gave|sent|provided) (?:you|that|this|it)\b|\balready (?:told|gave|said|sent|provided)\b/.test(lower) || ALREADY_TOLD_ES.test(lower),
    confusion: CONFUSION.some((r) => r.test(lower)) || CONFUSION_ES.some((r) => r.test(lower)) || /^(?:\?+|what\??|wut\??|eh\??|[¿]?c[oó]mo[?]*|[¿]?perd[oó]n[?]*|[¿]?qu[eé][?]*)$/u.test(lower),
    whyAsked: WHY_ASKED.test(lower) || WHY_ASKED_ES.test(lower),
    status, dispatch, booking, change,
    actionAsk: status || dispatch || booking || change, // asks for something this assistant cannot do or see
    identity: IDENTITY.some((r) => r.test(lower)) || IDENTITY_ES.test(lower),
    reset: RESET.test(lower) || RESET_ES.test(lower),
    abandon: ABANDON.some((r) => r.test(lower)) || ABANDON_ES.some((r) => r.test(lower)) || (ABANDON_SHORT.test(lower) && words.length <= 7),
    falseAlarm: (FALSE_ALARM.test(lower) || FALSE_ALARM_ES.test(lower)) && !/\b(?:todav[ií]a|sigue|pero|a[uú]n)\b/u.test(lower) && !/\b(?:still|but|however|though|yet|keeps?|won'?t stop|not stopp\w+)\b/.test(lower),
    correction: CORRECTION.test(lower) || CORRECTION_ES.test(lower),
    wrongValue: WRONG_VALUE.test(lower) || WRONG_VALUE_ES.test(lower),
    skip: SKIP.test(lower) || SKIP_ES.test(lower),
    dontKnow: DONT_KNOW.test(lower) || DONT_KNOW_ES.test(lower) || /^(?:idk|dunno|maybe)[.!, ]*$/.test(lower),
    summaryAsk: SUMMARY.test(lower) || SUMMARY_ES.test(lower),
    question: /[?？]\s*$/.test(t) || /^¿/.test(t) || ((WH_START.test(lower) || WH_START_ES.test(lower)) && words.length >= 3),
    noise: isNoise(t),
    smalltalkOnly: GREETING.test(lower) || THANKS.test(lower) || ACK.test(lower),
  };
}
