// Spanish wording for the conversation engine. SAME keys and shapes as phrases.js (a test enforces that), so every
// message the customer can see exists in both languages.
//
// STATUS: written by an AI assistant for a development build. It has NOT been reviewed by a native Spanish speaker or a
// licensed plumber, and it has not been tested with real Spanish-speaking customers (KI-12, KI-62). Register: neutral
// Latin American Spanish, formal "usted". The honesty rules in phrases.js apply unchanged: nothing is said to be recorded,
// sent, booked or dispatched unless the engine just confirmed it, and no time, price, arrival or callback is promised.

export const TEXT_ES = {
  recorded: "Gracias. Su solicitud quedó registrada para que el equipo del negocio la revise. No puedo prometer cuándo le responderán.",
  recordedEmergency: "Sus datos quedaron registrados para que el equipo del negocio los revise. No puedo enviar a nadie ni prometer un tiempo de respuesta, así que siga las medidas de seguridad de arriba.",
  notSaved: "No pude guardar sus datos en este momento, así que el negocio NO los ha recibido.",
  noDb: "No puedo guardar sus datos en este momento, así que no puedo pasarle nada al negocio desde este chat.",
  limited: "Este chat llegó a su límite de longitud. No puedo recibir más mensajes aquí.",
  handoffNeedDetails: "No puedo comunicarle con una persona en vivo desde este chat. Puedo registrar una solicitud para que una persona del negocio la revise cuando tenga sus datos.",
  handoffRecorded: "Su solicitud para hablar con una persona quedó registrada para el equipo del negocio. No puedo prometer cuándo le responderán.",
  handoffNotSaved: "No pude registrar su solicitud para hablar con una persona en este momento, así que el negocio NO la ha recibido.",
  generic: "Puedo ayudar a organizar su consulta de plomería para el equipo del negocio. No puedo programar visitas ni dar precios.",
  aiDown: "No puedo consultar eso en este momento.",
  handoffIncluded: "Su solicitud para hablar con una persona está incluida, pero no puedo prometer cuándo le responderán.",
  alreadyRecordedAsk: "Su solicitud ya está registrada. ¿Puedo ayudarle con algo más?",
  alreadyRecordedNoChange: "Su solicitud ya está registrada. No puedo cambiarla desde aquí; por favor comuníquese directamente con el negocio para agregar datos.",
  idle: ["Aquí estoy. Cuénteme el problema de plomería o pregúnteme sobre el negocio.", "Cuando quiera, dígame qué pasa con su plomería o hágame una pregunta sobre el negocio."],
  tryLater: "Por favor, inténtelo de nuevo en unos minutos.",
  noDbWithRetry: "No puedo guardar sus datos en este momento, así que no puedo pasarle nada al negocio desde este chat. Por favor, inténtelo de nuevo en unos minutos.",
  nothingYet: "Todavía no tengo ningún dato suyo y no se ha registrado nada.",
  callBusiness: (phone) => `Por favor, llame directamente al negocio al ${phone} o inténtelo de nuevo en unos minutos.`,
  justRepeat: (t) => `Le repito: ${t}`,
  sure: (t) => `Claro. ${t}`,
  unitWord: "unidad",
  summary: {
    problem: (v) => `el problema: "${v}"`, name: (v) => `nombre: ${v}`, phone: (v) => `teléfono: ${v}`, email: (v) => `correo: ${v}`,
    address: (v, u) => `dirección: ${v}${u ? `, unidad ${u}` : ""}`, zip: (v) => `código postal: ${v}`, urgency: (now) => `urgencia: ${now ? "está pasando ahora" : "puede esperar"}`,
    recorded: (items) => `Su solicitud está registrada con: ${items}.`, partial: (items) => `Hasta ahora tengo ${items}. No se registra nada hasta que tenga lo que necesito.`,
  },
};

export const PROMPTS_ES = {
  issue: [
    "¿Cuál es el problema de plomería?",
    "¿Podría contarme qué pasa con su plomería? Por ejemplo, una fuga, un drenaje tapado o que no hay agua caliente.",
  ],
  name: ["¿Cuál es su nombre y apellido?", "¿Por quién debe preguntar el equipo? Con nombre y apellido basta."],
  phone: ["¿Cuál es el mejor número de teléfono para comunicarnos con usted?", "¿A qué número de teléfono puede llamarle el equipo?"],
  zip: ["¿Cuál es el código postal (ZIP) de la propiedad?", "¿Y el código postal (ZIP) de la propiedad?"],
  address: ["Si gusta, ¿cuál es la dirección (y el apartamento o unidad, si aplica) donde se necesita el trabajo? Puede omitirlo.", "¿Quiere agregar la dirección y el número de apartamento o unidad? Es opcional."],
  urgency: ["¿Está pasando ahora mismo o puede esperar?", "¿Es urgente ahora mismo o puede esperar?"],
};

export const RETRY_ES = {
  name: [
    "No entendí un nombre. Por favor escriba su nombre y apellido.",
    "Perdón, todavía no tengo un nombre que pueda usar. Sirve nombre y apellido, o diga \"omitir\" para dejarlo fuera.",
  ],
  phone: [
    "Eso no parece un número de teléfono válido de EE. UU. Por favor envíe un número de 10 dígitos, como 512-555-0142.",
    "Perdón, sigo sin poder leer eso como un número válido de EE. UU. Envíe 10 dígitos como 512-555-0142 o, si prefiere, un correo electrónico.",
  ],
  zip: ["Por favor envíe el código postal (ZIP) de 5 dígitos del servicio.", "Todavía necesito un código postal (ZIP) de 5 dígitos, como 62701, o diga \"omitir\" para dejarlo fuera."],
  urgency: [
    "¿Está pasando ahora mismo o puede esperar? Responda \"ahora\" o \"puede esperar\".",
    "Responda \"ahora\" si está pasando en este momento, \"puede esperar\" si no es urgente, o \"omitir\".",
  ],
  issue: [
    "Necesito una descripción breve del problema. Por ejemplo: una fuga, un drenaje tapado, no hay agua caliente, un inodoro que no deja de correr.",
    "Dígame con sus propias palabras qué pasa, aunque sean pocas. O diga \"quiero hablar con una persona\" y registraré una solicitud para alguien del negocio.",
  ],
};

export const WHY_ES = {
  issue: "Lo pregunto para que el equipo del negocio sepa cuál es el problema.",
  name: "Lo pregunto para que el equipo sepa por quién preguntar. Puede decir \"omitir\" para dejarlo fuera.",
  phone: "Lo pregunto para que el equipo tenga cómo comunicarse con usted sobre esta solicitud. No puedo prometer cuándo le responderán.",
  zip: "Lo pregunto para que el equipo pueda verificar si la propiedad está en la zona que atiende el negocio. Puede decir \"omitir\" para dejarlo fuera.",
  urgency: "Lo pregunto para que el equipo vea si esto está pasando ahora mismo. Puede decir \"omitir\" para dejarlo fuera.",
};

export const SAY_ES = {
  greeting: (biz) => [
    `¡Hola! Soy un asistente automatizado${biz ? ` de ${biz}` : ""}. Puedo responder preguntas con la información verificada del negocio o registrar una solicitud de plomería para el equipo. ¿Qué está pasando?`,
    "Hola de nuevo. Dígame qué necesita: una pregunta sobre el negocio o el problema de plomería que quiere que el equipo revise.",
  ],
  thanksOpen: ["De nada.", "Con gusto."],
  thanksDone: ["De nada. ¿Puedo ayudarle con algo más?", "Con gusto. Si surge algo más, solo pregunte."],
  ack: ["Entendido.", "Gracias."],
  ackName: (n) => [`Gracias, ${n}.`, `Entendido, ${n}.`],
  gotAddress: (a) => `Gracias, tengo la dirección como ${a}.`,
  addressUpdated: (a) => `Gracias, cambié la dirección a ${a}.`,
  addressUpdatedAfterSave: (a) => `Gracias, la dirección de su solicitud ahora es ${a}. No puedo decir cuándo responderá alguien.`,
  addressNotUpdated: "No pude actualizar la dirección de su solicitud. Por favor indíquela directamente al negocio.",
  skipped: ["No hay problema, lo dejamos fuera.", "Está bien, lo dejo fuera."],
  dontKnowOptional: ["Está bien, lo dejamos fuera.", "No se preocupe, lo omito."],
  mildFrustration: ["Perdón por eso. Seré breve.", "Lo siento, iré al grano."],
  strongFrustration: ["Lamento que esto haya sido frustrante.", "Lamento no haber sido de más ayuda."],
  frustrationOffer: "Si prefiere que una persona le dé seguimiento, solo dígalo y registraré una solicitud para alguien del negocio. No puedo transferirle en vivo.",
  frustrationHandoff: "No puedo transferirle en vivo desde este chat.",
  confusionGeneric: [
    "Perdón por la confusión. Soy un asistente automatizado: puedo responder preguntas con la información verificada del negocio y registrar una solicitud para el equipo. ¿En qué le gustaría ayuda?",
    "Se lo digo sencillo: cuénteme el problema de plomería o haga una pregunta sobre el negocio, y yo me encargo desde ahí.",
  ],
  privacyRefusal: "No puedo compartir información de otros clientes, de otros negocios ni de cómo está configurado este asistente.",
  offTopic: (biz) => `Solo puedo ayudar con preguntas y solicitudes de plomería${biz ? ` de ${biz}` : ""}.`,
  identity: "Soy un asistente de texto automatizado, no una persona. Puedo responder preguntas con la información verificada del negocio y registrar una solicitud para que el equipo la revise.",
  statusBefore: "No puedo enviar a nadie, ver horarios de llegada ni consultar visitas desde este chat. Puedo registrar su solicitud para que el equipo del negocio la revise cuando tenga sus datos.",
  statusAfter: "Su solicitud está registrada para que el equipo del negocio la revise. No puedo ver si alguien ya actuó sobre ella ni prometer cuándo le responderán.",
  dispatchNote: "No puedo enviar a nadie desde este chat, pero sí puedo registrar su solicitud para el equipo del negocio.",
  bookingNote: "No puedo reservar ni programar visitas desde este chat. El equipo del negocio confirma las citas.",
  changeNote: "No puedo ver, confirmar, cambiar ni cancelar citas desde este chat. Por favor comuníquese directamente con el negocio.",
  abandonOpen: "No hay problema. No se registró nada de este chat. Si necesita algo más adelante, aquí estaré.",
  abandonDone: "Entendido. Su solicitud sigue registrada para que el equipo del negocio la revise.",
  falseAlarm: (num) => `Me alegra saberlo. Como surgió un problema de seguridad, siga las medidas de seguridad de arriba y llame al ${num} si tiene dudas.`,
  reset: "De acuerdo, empezamos de nuevo. Todavía no se ha registrado nada.",
  resetDone: "Su solicitud ya está registrada y este chat no puede tomar una segunda. Para enviar algo distinto, comuníquese directamente con el negocio o inicie un chat nuevo.",
  correctedAfterSave: "No puedo cambiar desde este chat una solicitud que ya está registrada. Por favor comuníquese directamente con el negocio para corregirla.",
  repeatKnown: [
    "Ya compartí arriba todo lo que tengo verificado sobre eso.",
    "Eso es todo lo que tengo verificado sobre ese tema y no quiero adivinar.",
  ],
  repeatUnknown: [
    "No tengo información verificada sobre eso y no quiero adivinar.",
    "Sigo sin tener una respuesta verificada a eso, así que no voy a adivinar.",
  ],
  offerPerson: "Puedo registrar una solicitud para que una persona del negocio le dé seguimiento. ¿Le gustaría? Responda sí o no.",
  offerDeclined: "De acuerdo, no lo haré.",
  loopBreak: "No quiero seguir repitiéndome.",
  followUpFromRecorded: "Una persona del negocio puede darle seguimiento a partir de su solicitud registrada.",
  stuckContact: "Estoy teniendo problemas para obtener un teléfono o correo que pueda usar, así que no puedo registrar una solicitud desde este chat.",
  stuckIssue: "Omitiré la descripción. Aún puedo registrar una solicitud para que una persona del negocio la revise si tengo sus datos de contacto.",
  recoveredStuck: "Gracias, eso funcionó.",
  nearLimit: "Este chat está cerca de su límite de longitud.",
  emergencyReminder: (num, lifeSafety) => [
    lifeSafety ? `Siga las medidas de seguridad que le di arriba. Si alguien está en peligro o no puede seguirlas, llame al ${num} ahora.` : "Siga las medidas de seguridad que le di arriba.",
    lifeSafety ? `Las medidas de seguridad de arriba siguen vigentes. Si usted u otra persona puede estar en peligro, llame al ${num} ahora.` : "Las medidas de seguridad de arriba siguen vigentes.",
  ],
  junk: ["No pude leer eso. ¿Podría decirlo de otra forma?", "Perdón, eso no llegó con claridad. ¿Podría escribirlo de nuevo?"],
  partialRecorded: "Registré su mensaje de emergencia para que el equipo del negocio lo revise, pero todavía no tienen cómo comunicarse con usted y no puedo prometer cuándo lo verá alguien.",
  partialNotSaved: "No pude guardar su mensaje de emergencia en este momento, así que el negocio NO lo ha recibido.",
  updateNotSaved: "No pude guardar ese cambio en este momento, así que el negocio conserva los datos que registré antes.",
  noContactPartial: "Su mensaje de emergencia ya está registrado para el equipo del negocio, pero sin un teléfono o correo no pueden comunicarse con usted a partir de él.",
  abandonPartial: "Entendido. El mensaje de emergencia que ya registré sigue archivado para que el equipo del negocio lo revise. No puedo prometer cuándo lo verá alguien.",
  resetPartial: "No puedo retirar el mensaje de emergencia que ya está registrado para el equipo del negocio, así que no empezaré de nuevo. Aún puede enviar un teléfono u otros datos para agregarlos.",
  updated: ["Gracias, ya lo actualicé.", "Entendido, ya lo cambié."],
  fixing: ["De acuerdo, vamos a corregirlo.", "No hay problema, lo corregimos."],
  autoHandoff: "Marqué esta conversación para que una persona del negocio la revise. No puedo prometer cuándo responderá alguien, y necesito un teléfono o correo para pasar algo.",
  noContactCannotRecord: "Sin un teléfono o correo no puedo registrar una solicitud para el equipo.",
  nearLimitHint: "Este chat está cerca de su límite de longitud, así que envíe su teléfono ahora si quiere que se registre una solicitud.",
  noContactAdviceGeneric: "Por favor inténtelo de nuevo en unos minutos o comuníquese con el negocio de otra forma.",
};

export const FIELD_LABEL_ES = { phone: "número de teléfono", email: "correo electrónico", zip: "código postal", address: "dirección", name: "nombre", urgency: "urgencia", issue: "descripción" };
