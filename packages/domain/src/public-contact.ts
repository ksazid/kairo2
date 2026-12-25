/**
 * Public contact contract (loop24 Slice E, Sazid decision
 * 2026-12-24): a publicly available phone/email/address/
 * website — sourced from the brand website, its Google
 * Places listing, or owner-confirmed as the public contact —
 * is allowed in the AI packet and reusable as the post
 * CTA/caption contact, always with its source labelled.
 * Everything else is scrubbed/refused: private or
 * non-public markers, unknown provenance, IBAN/bank
 * details, placeholder/TODO values and malformed partials
 * never reach a CTA, caption or packet.
 *
 * Provenance is structural, never guessed from prose: the
 * caller supplies the source (website extraction, Places
 * typed fact, or the owner-confirmed identity.contact
 * field whose question is "How should people book or
 * contact you?"). A phone-shaped string in evidence prose
 * with no such provenance stays unknown and is scrubbed
 * by the packet pass exactly as before.
 */
export type PublicContactSource =
  | "website" | "google-places" | "owner-confirmed-public";
export type PublicContactKind =
  | "phone" | "email" | "website" | "address"
  // Owner-confirmed public instruction with no literal
  // ("Message us on WhatsApp") — owner source only,
  // extraction "Contact us" stays junk.
  | "instruction";
export interface PublicContactPart {
  kind: PublicContactKind; value: string;
}
export interface PublicContactVerdict {
  ok: boolean;
  parts: PublicContactPart[];
  source?: PublicContactSource;
  /** Human label, e.g. "Public contact · Google Places". */
  sourceLabel?: string;
  reasons: string[];
}
export interface ContactFieldLike {
  fieldKey: string; value: string; state: string;
  evidenceQuote?: string; brandId?: string;
}

export const PUBLIC_CONTACT_SOURCE_LABEL:
  Record<PublicContactSource, string> = {
  website: "Public contact · brand website",
  "google-places": "Public contact · Google Places",
  "owner-confirmed-public":
    "Public contact · owner-confirmed public",
};

const PRIVATE_MARKER = new RegExp(
  "\\b(?:private|personal|home|internal|staff[ -]only|"
  + "do not (?:share|publish|post|use)|not for publication|"
  + "not public|non[ -]?public)\\b[^.]{0,24}"
  + "\\b(?:phone|mobile|number|email|address|contact|line)\\b"
  + "|\\b(?:phone|mobile|number|email|address|contact)\\b"
  + "[^.]{0,24}\\b(?:private|personal|internal only|"
  + "do not (?:share|publish|post|use)|not for publication)\\b"
  + "|\\bmy (?:mobile|personal (?:phone|number|email))\\b"
  + "|\\bdo not (?:share|publish|post)\\b"
  + "|\\bnot for publication\\b|\\binternal only\\b"
  + "|\\bstaff only\\b"
  /* Private label + value with no contact noun
     (loop31 C table fragment: "| private |
     +356… |", "private: hello@…") is the same
     private marker. */
  + "|\\b(?:private|personal|internal)\\b[ \\t]*[:|]"
  + "[ \\t]*(?:\\+?\\d|[a-z0-9._%+-]+@)"
  /* Markdown-wrapped private label (loop32 C):
     "**Private:** +356…", "**Private mobile:** …"
     is the same private marker, wrapper or not. */
  + "|\\b(?:private|personal|internal)\\b"
  + "(?:[ \\t]+(?:mobile|phone|number|email|address"
  + "|contact|line))?"
  + "(?:\\*\\*\\*|\\*\\*|___|__|~~|```|``|\\*|_|`)?"
  + "[ \\t]*[:|][ \\t]*"
  + "(?:\\*\\*\\*|\\*\\*|___|__|~~|```|``|\\*|_|`)?"
  + "[ \\t]*(?:\\+?\\d|[a-z0-9._%+-]+@)", "i");
/* Loop30 C: underscore is a word character, so \b
   never fired inside markdown emphasis ("__TODO__",
   "_placeholder_", "**_TODO_**") and the placeholder
   classified clean; the boundary is structural
   (letter/digit neighbour) like the packet scrub.
   "yourbank" (glued/spaced/hyphen/underscore, host,
   mailbox or instruction) is placeholder vocabulary
   like yourcompany and refuses alike. */
/* Loop31 C simplified placeholder vocabulary: ONE
   core for every surface (CTA/caption/packet/hybrid).
   your+sector/site (yourclinic/yourhotel/
   yourrestaurant/youragency/yoursalon/yoursite, glued/
   spaced/hyphen/underscore, any glued tail) and the
   template-name tokens (companyname/businessname/
   mysite) are placeholder like yourbank/yourcompany;
   domain/website count only as a host/mailbox label
   below, so "website design"/"domain name services"
   prose stays clean. */
/* Separator joint (loop33 C): your-clinic /
   your_hotel / your.restaurant / your/agency /
   your:salon / your--clinic / "your - clinic" are
   the same placeholder token in every joint, and
   mywebsite/my-website/my_website joins mysite.
   A single space keeps the existing safety
   judgement; packet prose ("your clinic dental
   care", "my website design") is judged by the
   span pass, which never claims spaced prose. */
/* Any-punctuation joint (loop34 C): the separator
   is never a new judgement — your;clinic /
   your,clinic / your\\clinic / your#clinic /
   your$clinic / your%clinic / your&clinic /
   your=clinic / your?clinic / your'clinic /
   your•clinic / your—clinic / "your, clinic" /
   "your — restaurant" and company;name /
   my;website in every punctuation joint are the
   same placeholder token. Spaced prose keeps the
   existing split: "your clinic" safety-refuses
   but packet prose stays, "company name" /
   "my website" prose stays clean. */
/* Repeated/mixed/fullwidth joint (loop35 C):
   "your , , clinic", "your ; | clinic" and the
   fullwidth joints "your；clinic" / "your：clinic" /
   "your、clinic" are the same placeholder token —
   the joint is any run of punctuation (ASCII or
   fullwidth) with optional spaces between marks,
   never a new judgement. Wider noun set
   (studio/shop/practice) and template verbs
   (insert;name / enter;website) join the one core;
   spaced prose keeps the existing split. */
export const PLACEHOLDER_PUNCT =
  "[-_./|:+~;,\\\\@#$%^&*=?!'\"`•·—–…«»‹›()\\[\\]{}<>¡¿§°"
  + "；：、，。！？｜／＼～＠＃＄％＾＆＊＝＋＇＂｀－＿．，"
  + "「」『』【】（）［］｛｝〈〉《》·・]";
export const PLACEHOLDER_PUNCT_JOINT =
  `(?:(?:[ \\t]*${PLACEHOLDER_PUNCT}[ \\t]*)+)`;
export const PLACEHOLDER_SEPARATOR =
  `(?:${PLACEHOLDER_PUNCT_JOINT}|[ \\t])`;
export const PLACEHOLDER_NOUN =
  "(?:clinic|hotel|restaurant|agency|salon|site"
  + "|company|business|brand|domain|website|bank"
  + "|studio|shop|practice)";
export const PLACEHOLDER_TOKEN_CORE =
  `(?:your${PLACEHOLDER_NOUN}[a-z0-9]*`
  + `|your${PLACEHOLDER_SEPARATOR}${PLACEHOLDER_NOUN}`
  + "(?:ing)?\\d*"
  + `|(?:company|business|brand)${PLACEHOLDER_PUNCT_JOINT}?name`
  /* domainname/websitename (loop32 C): the glued/
     joint template token like companyname; spaced
     "domain name services" prose stays clean. */
  + `|(?:domain|website)${PLACEHOLDER_PUNCT_JOINT}?name`
  + `|my${PLACEHOLDER_PUNCT_JOINT}?(?:site|website|domain`
  + "|business)\\d*"
  + `|my${PLACEHOLDER_PUNCT_JOINT}${PLACEHOLDER_NOUN}\\d*`
  /* Template verb + field in a punctuation joint
     (loop35 C): insert;name / enter;website /
     add;email claim whole; spaced verb prose
     ("enter website design contest") stays. */
  + `|(?:insert|enter|add|fill)${PLACEHOLDER_PUNCT_JOINT}`
  + "(?:name|website|domain|email|phone|address|town"
  + "|city|postcode|zip|clinic|hotel|restaurant|agency"
  + "|salon|site|company|business|brand|studio|shop"
  + "|practice|details|contact|number|here)"
  + `(?:${PLACEHOLDER_PUNCT_JOINT}here)?)`;
/* Legit editorial-word prose (loop36 C): a "todo
   list" (wedding/party planning), a "placeholder
   booking/deposit/date" or "placeholder for your
   appointment" is real sector copy, not a template
   slot — only the bare editorial token refuses.
   Dotted T.B.D./T.O.D.O. and a field+here slot
   ("name here", "phone here") refuse like TODO. */
const PLACEHOLDER = new RegExp(
  "(?<![a-z0-9])(?:todo(?![ \\t]+list\\b)"
  + "|placeholder(?![ \\t]+(?:booking|deposit|date"
  + "|appointment|reservation)\\b"
  + "|[ \\t]+for[ \\t]+(?:your|the)[ \\t]+"
  + "(?:appointment|date|booking|reservation|event)\\b)"
  /* Dotted T.B.C./T.B.A./T.O.D.O. (loop37 C)
     refuse like T.B.D.; sample/dummy/test
     text/user/account and a to-do/pending
     editorial clause ("to-do: add phone",
     "pending: opening hours") are template
     slots, while "to-do list" / "pending
     bookings" prose (no field) stays clean. */
  + "|t\\.[ob]\\.[acd]\\.?|t\\.o\\.d\\.o\\.?"
  + "|(?:sample|dummy|test|demo|fake)[ \\t_-]+"
  + "(?:text|content|copy|data|user|account)"
  + "|(?:test|demo|fake)(?:user|account)"
  + "|(?:to-do|to[ \\t]+do|pending)"
  + "(?:[ \\t]*[:\\-–—][ \\t]*|[ \\t]+)"
  + "(?:(?:add|insert|enter|fill|provide|update"
  + "|complete)[ \\t]+)?(?:your[ \\t]+|the[ \\t]+)?"
  + "(?:opening[ \\t]+hours|hours|phone|email|address"
  + "|website|domain|town|city|postcode|zip|location"
  + "|details|information|info|name|price|offer|photo"
  + "|contact|number|salary|wages|earnings|remuneration"
  + "|dob|date[ \\t]+of[ \\t]+birth|birthday|amount)"
  + "|(?:name|phone|email|address|town|city|website"
  + "|domain|contact|salary|dob|date[ \\t]+of[ \\t]+birth"
  + "|birthday)[ \\t]+here"
  + "(?![ \\t]+(?:is|was|are|were)\\b)"
  + "|tba|tbc|tbd|xxx+|lorem(?: ipsum)?|dummy|"
  + "to be (?:confirmed|added|advised|announced|determined|arranged)|coming soon|"
  + `your${PLACEHOLDER_SEPARATOR}`
  + "(?:name|phone|email|number|town|address|contact|"
  + "website|mobile|bank|banking|clinic|hotel|restaurant|agency|salon|site|domain|zip|postcode|studio|shop|practice|business|company|brand|salary|dob|amount|wages|earnings)"
  + `|${PLACEHOLDER_TOKEN_CORE}|insert[ _-]|add your|fill[ _-]in|`
  /* Spaced template verb + field (loop35 C) is
     template copy as a contact value; packet prose
     keeps the punct-joint-only claim above. */
  + "(?:insert|enter|add)[ \\t]+(?:your[ \\t]+|the[ \\t]+)?"
  + "(?:name|website|domain|email|phone|address|town"
  + "|city|postcode|zip|details|contact|number|here|salary"
  + "|wages|earnings|remuneration|dob|amount|date"
  + "|date[ \\t]+of[ \\t]+birth|birthday)|"
  /* Date-format placeholder (loop39 C): DD/MM/YYYY
     and kin are a template slot, never a DOB. */
  + "(?:dd|mm|yyyy|yy)[\\/.-](?:dd|mm|yyyy|yy)"
  + "(?:[\\/.-](?:dd|mm|yyyy|yy))?|"
  + "n/?a|unknown|not (?:known|stated|available))(?![a-z0-9])"
  + "|[{<\\[(][^}>\\])]{0,40}[}>\\])]|\\$\\{?[a-z_]+\\}?", "i");
/* Markdown-wrapped holder (loop33 C): the wrapper
   is never a new judgement — "__account holder:__",
   "**account** holder", "account **holder**",
   "**Holder:**" refuse like the bare label. The
   boundary is structural (letter/digit neighbour)
   because underscore is a word character. */
const MD_WRAP =
  "(?:\\*\\*\\*|\\*\\*|___|__|~~|```|``|\\*|_|`)";
/* Private label + value (loop35 C, loop36 C
   salary/DOB paraphrases): DOB/passport/salary and
   the routing/card/PIN/Eircode/PIN-code label+value
   are one span on every surface — refuse CTA/
   caption/residual, scrub packet whole incl. the
   label and any possessive holder ("Jane's salary"),
   never a label fragment beside [pii]. A value
   shape is required, so legit prose stays:
   "competitive salary and benefits", "salary
   negotiable / DOE / depending on experience",
   "salary sacrifice/review", "pay and benefits",
   "income protection", "DOB required", "date of
   birth required for booking", "we celebrate
   birthdays", "born and raised in Mdina".
   Salary decision (loop36 C): a labelled exact
   personal amount scrubs (salary/wages/earnings/
   income/compensation/stipend/pension, qualified
   pay, earns/paid + period), while a generic job
   range/band ("salary range €40,000-€50,000",
   "salary £45,000 - £55,000 depending on
   experience", "salary from €40,000") is public
   recruitment copy and is preserved whole — the
   range joint after the first amount vetoes the
   claim, so no half-range fragment orphans. */
const PRIVATE_SEP =
  `(?:[ \t\n]+(?:is|was|are|were)[ \t]*${MD_WRAP}?`
  + `[ \t]*[:#=|\-—–]?[ \t]*${MD_WRAP}?[ \t]*`
  + `|${MD_WRAP}?[ \t\n]*[:#=|][ \t\n]*${MD_WRAP}?[ \t\n]*`
  /* Fragment joints (loop42 C): a comma/semicolon
     or newline between label/qualifier and value
     ("salary: supplied editorial, €", "salary\n€")
     is the same span, never a value fragment. */
  + `|[ \t]*[,;][ \t\n]*${MD_WRAP}?[ \t]*`
  + `|\n[ \t]*${MD_WRAP}?[ \t]*`
  /* Wrapped value (loop39 C): "salary **€4,200**" /
     "DOB **4 Nov 1991**" — the markdown/bracket
     wrapper around the value is part of the span. */
  + `|[ \t]*[-—–][ \t]*${MD_WRAP}?[ \t]*`
  /* Slash joint (loop40 C): "salary / €4,200". */
  + `|[ \t]*\/[ \t]*${MD_WRAP}?[ \t]*`
  + `|[ \t]*[(\[{<][ \t]*${MD_WRAP}?[ \t]*`
  + `|[ \t]+${MD_WRAP}?[ \t]*)`;
const PRIVATE_MONTH =
  "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept"
  + "|oct|nov|dec)[a-z]*";
const PRIVATE_DATE =
  "(?:\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}"
  + "|\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{2,4}"
  /* Compact YYYYMMDD behind a DOB label only. */
  + "|\\d{4}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\\d|3[01])"
  + `|\\d{1,2}(?:st|nd|rd|th)?[ \t]+${PRIVATE_MONTH}`
  + "[ \t]+\\d{2,4}"
  + `|${PRIVATE_MONTH}[ \t]+\\d{1,2}(?:st|nd|rd|th)?`
  + ",?[ \t]+\\d{2,4})";
const PRIVATE_MONEY =
  "(?:[€$£]|eur|usd|gbp)?[ \t]*\\d[\\d,]*"
  + "(?:[ \t]\\d{3})*(?:\\.\\d+)?";
const PRIVATE_MONEY_TAIL =
  "(?:[ \t]*(?:k|eur|usd|gbp|euros?|pounds?|dollars?))?"
  + "(?:[ \t]*(?:\/|per[ \t]+|a[ \t]+)"
  + "(?:calendar[ \t]+)?(?:month|year|annum|week|hour)"
  + "|[ \t]+(?:monthly|annually|yearly|weekly)"
  + "|[ \t]*(?:pcm|pa|p\\.a\\.)"
  + "|[ \t]+(?:gross|net)"
  + "(?:[ \t]+per[ \t]+(?:month|year|annum))?"
  + "|[ \t]+before[ \t]+tax)?"
  + "(?:[ \t]*[)\\]])?";
/* A range joint after the amount is generic job
   copy, never a personal exact salary. */
const PRIVATE_NOT_RANGE =
  /* No partial-amount backtrack either: a shorter
     money match ("£45" of "£45,000 - £55,000")
     must not claim half a range. */
  "(?!\\d|[,\\.]\\d|[ \t]*[-–—][ \t]*"
  + "(?:[€$£]|eur|usd|gbp)?[ \t]*\\d"
  + "|[ \t]+to[ \t]+(?:[€$£]|eur|usd|gbp)?"
  + "[ \t]*\\d)";
const PRIVATE_POSSESSIVE =
  "(?:(?:[a-z][a-z'’-]+['’]s|her|his|their|my|your)"
  + "[ \t]+)?";
/* Editorial / supplied head (loop38 C): an editorial
   note/copy/instruction/label, a note to the editor,
   for-editorial-use, supplied/provided/attached
   (details/copy, as public, by owner) or a bare
   public label in front of a private label+value is
   part of the private span whole — "editorial note:
   salary €4,200", "[editorial: DOB 4 Nov 1991]",
   "copy says her salary is €4,200", "supplied-as-
   public DOB 4 Nov 1991", "public salary: €4,200"
   scrub/refuse with no editorial fragment orphaned.
   The head only claims when a private label+value
   follows, so editorial services/photo credit, a
   salary range/job and a birthday party/offer stay
   exact. A bracket wrapper around the whole clause
   claims with it. */
/* Head joint (loop39 C): hyphen/underscore/slash
   joints are the same head ("editorial-note",
   "supplied_details", "internal-use-only",
   "editorial/internal"), never a new judgement. */
/* Fragment joints (loop42 C): pipe/plus/ampersand/
   dot/colon/semicolon/comma/dash/bracket/newline
   joints ("supplied|editorial", "supplied,
   editorial,", "editorial — supplied —",
   "supplied (editorial)") are the same head. */
const PRIVATE_HEAD_JOINT =
  "[ \\t\\n\\-_/|+&.:;,—–()\\[\\]]+";
/* Confidential / editorial-note / supplied-source
   phrases (loop40 C): the same head/mid/tail class
   in fresh wording — "strictly private: salary",
   "eyes only: DOB", "back-office note: salary",
   "forwarded by owner: salary", "intake form:
   DOB", "salary in confidence €", "salary € —
   keep private" claim whole; the phrase only
   claims beside a private label+value (or as its
   mid/tail), so restricted parking, sensitive
   skin, payroll services, a reminder to book and
   a footnote on prices stay exact. */
const PRIVATE_NOTE_PHRASE =
  "(?:(?:briefing|handoff|handover|admin|office"
  + "|back[ \\t_-]+office|hr|payroll|file"
  + "|production|typesetter|designer|layout"
  + "|proofreader|copy[ \\t_-]?edit"
  + "|fact[ \\t_-]?check|sub[ \\t_-]?editor"
  + "|editorial|internal|staff|private|working"
  + "|rough|house|master|unapproved|intake"
  + "|onboarding|personnel|employee|background"
  + "|form)[ \\t_-]+)?"
  + "(?:notes?|copy|draft|memo|annotation|footnote"
  + "|aside|reminder|query|briefing|file|record"
  + "|form|entry|questionnaire)";
const PRIVATE_CONFIDENTIAL_PHRASE =
  "(?:strictly[ \\t_-]+(?:private|confidential)"
  + "|privileged[ \\t]+and[ \\t]+confidential"
  + "|(?:for[ \\t]+your[ \\t]+)?eyes[ \\t]+only"
  + "|not[ \\t]+for[ \\t]+(?:sharing|quoting"
  + "|distribution|publication)"
  + "|(?:please[ \\t]+)?keep[ \\t]+(?:this[ \\t]+)?"
  + "(?:private|confidential)"
  + "|between[ \\t]+us|in[ \\t]+confidence"
  + "|under[ \\t]+embargo|off[ \\t_-]+record"
  + "|not[ \\t]+yet[ \\t]+approved"
  + "|(?:pending|awaiting|subject[ \\t]+to)"
  + "[ \\t]+approval"
  + "|(?:please[ \\t]+)?do[ \\t]+not[ \\t]+"
  + "(?:quote|distribute|circulate|forward|share"
  + "|publish|post)"
  + "|restricted(?:[ \\t]+circulation)?|sensitive"
  + "|personal[ \\t]+data"
  + "|(?:for[ \\t]+)?reference[ \\t]+only"
  + "|fyi[ \\t]+only"
  + "|for[ \\t]+(?:info|information)[ \\t]+only"
  + "|information[ \\t]+only|heads[ \\t_-]+up"
  + "|note[ \\t]+to[ \\t]+self|memo[ \\t]+to[ \\t]+file"
  + "|(?:for|to)[ \\t]+the[ \\t]+editor"
  + "|editor[ \\t]+please[ \\t]+note"
  + "|query[ \\t]+to[ \\t]+(?:the[ \\t]+)?editor"
  + "|in[ \\t_-]+house(?:[ \\t]+only)?"
  + "|back[ \\t_-]+office|payroll|hr"
  + "|nb|ps|p\\.s\\.)";
const PRIVATE_SUPPLIED_PHRASE =
  "(?:(?:forwarded|relayed|passed[ \\t]+on|entered"
  + "|typed|written)[ \\t]+by[ \\t]+(?:the[ \\t]+)?"
  + "(?:owner|brand|client|employer)"
  + "|(?:quoted|verbatim)[ \\t]+from[ \\t]+"
  + "(?:the[ \\t]+)?(?:owner|brand|client|employer)"
  + "|copied[ \\t]+from[ \\t]+(?:the[ \\t]+)?"
  + "(?:owner|brand|client)(?:['’]s)?"
  + "(?:[ \\t]+(?:email|message|note|form))?"
  + "|taken[ \\t]+from[ \\t]+(?:the[ \\t]+)?"
  + "(?:supplied|provided|attached|owner|intake"
  + "|onboarding)(?:[ \\t]+(?:form|copy|details"
  + "|email|message|note))?"
  + "|from[ \\t]+the[ \\t]+(?:intake|onboarding)"
  + "[ \\t]+form"
  + "|submitted[ \\t]+via[ \\t]+(?:the[ \\t]+)?form"
  + "|in[ \\t]+(?:the[ \\t]+)?"
  + "(?:owner|brand|client)(?:['’]s)?[ \\t]+"
  + "(?:own[ \\t]+)?words"
  + "|(?:owner|brand|client)(?:['’]s)?[ \\t]+"
  + "own[ \\t]+words"
  + "|(?:owner|brand|client|employer)[ \\t]+"
  + "(?:says|said|states|stated|reports|reported"
  + "|confirmed|notes|wrote|writes)"
  + "|(?:owner|brand|client)[ \\t_-]+"
  + "(?:sent|forwarded|entered|typed|written"
  + "|supplied|provided|submitted))";
/* Compound supplied/editorial qualifier (loop41 C):
   editorial/internal/confidential/private + supplied
   (either order, adverb or hyphen/underscore/slash
   joint), supplied for editorial/publication, supplied
   in editorial/internal notes, supplied by manager/
   editor/hr/payroll/admin (for publication/editorial),
   editorial notes/copy supplied and supplied editorial
   notes/details are one qualifier beside a private
   label+value or placeholder field — "editorial
   supplied salary", "supplied for editorial DOB",
   "salary supplied by manager for publication", "DOB
   supplied in editorial notes", "internal supplied
   pay", "confidential supplied birthday" scrub/refuse
   whole. The phrase only claims beside that label/
   field, so editorial services, supplied towels, a
   salary range/job and a birthday party/offer (no
   exact personal value) stay exact. */
/* Fresh compound class (loop42 C): supply-verb
   synonyms (furnished/shared/sent/given/handed
   over/passed along/contributed/delivered/lodged/
   filed/disclosed/noted/recorded/listed/entered),
   fresh actors (accountant/bookkeeper/proprietor/
   boss/finance/accounts/personnel/people team/
   assistant/secretary/coordinator/reception),
   press/newsroom contexts (for the editors/press/
   print/media/article/story/profile/caption/post,
   in the press/media pack, briefing/background
   notes, fact sheet, to/via newsroom/copy desk),
   adverbs (discreetly/quietly/separately/
   officially/formally) and punctuation joints are
   the same qualifier beside a salary/DOB label+
   value or placeholder field — heads/mids/tails/
   value-first/wrappers scrub/refuse whole, while
   furnished apartment, shared bathroom, editorial
   services, supplied towels and a salary range/
   birthday party (no exact personal value) stay
   exact. */
const PRIVATE_ACTOR =
  "(?:manager|editor|owner|brand|client|employer"
  + "|supervisor|director|founder|hr|payroll|admin"
  + "|staff|team|office|receptionist|accountant"
  + "|bookkeeper|proprietor|boss|finance|accounts"
  + "|personnel|people[ \\t]+team|assistant"
  + "|secretary|coordinator|reception|clerk"
  + "|registrar|partner|principal|administrator)";
const PRIVATE_SUPPLY_VERB =
  "(?:supplied|provided|attached|submitted|enclosed"
  + "|furnished|shared|sent(?:[ \\t]+in)?"
  + "|given(?:[ \\t]+out)?|contributed"
  + "|delivered|lodged|filed|disclosed|revealed"
  + "|noted|recorded|listed|entered|presented"
  + "|forwarded|relayed|circulated"
  + "|handed(?:[ \\t]+(?:over|in))?"
  + "|passed(?:[ \\t]+(?:along|on))?)";
const PRIVATE_SUPPLY_ADVERB =
  "(?:discreetly|quietly|separately|officially"
  + "|formally|privately|confidentially|internally"
  + "|editorially|personally)";
const PRIVATE_QUALIFIER_WORD =
  "(?:editorial|internal|confidential|private"
  + "|personal)(?:ly)?";
const PRIVATE_CONTEXT_NOUN =
  "(?:editorial|internal|confidential|private"
  + "|press|media|briefing|background|fact|newsroom"
  + "|copy[ \\t]+desk|editorial[ \\t]+desk"
  + "|press[ \\t]+office)";
const PRIVATE_QUALIFIER_CONTEXT =
  "(?:for[ \\t]+(?:the[ \\t]+)?"
  + "(?:editorial(?:[ \\t]+(?:use|notes?|copy"
  + "|purposes?))?|internal[ \\t]+use|publication"
  + "(?:[ \\t]+purposes?)?|editors?|press|print"
  + "|media|article|story|profile|caption|post"
  + "|feature|listing|website|brochure)"
  + "|(?:in|on)[ \\t]+(?:the[ \\t]+)?"
  + PRIVATE_CONTEXT_NOUN
  + "(?:[ \\t]+(?:notes?|copy|memo|file|record"
  + "|briefing|pack|kit|sheet|desk|office))?"
  + "|(?:to|via|through)[ \\t]+(?:the[ \\t]+)?"
  + "(?:newsroom|copy[ \\t]+desk"
  + "|editorial(?:[ \\t]+desk)?|press[ \\t]+office"
  + "|media[ \\t]+team|editors?)"
  + "|by[ \\t]+(?:the[ \\t]+)?" + PRIVATE_ACTOR
  + "(?:[ \\t]+for[ \\t]+(?:the[ \\t]+)?"
  + "(?:publication|editorial(?:[ \\t]+use)?"
  + "|press|print|media))?)";
const PRIVATE_QUALIFIER_PHRASE =
  "(?:"
  + PRIVATE_QUALIFIER_WORD
  + "(?:[ \\t\\-_/]+use)?" + PRIVATE_HEAD_JOINT
  + PRIVATE_SUPPLY_VERB
  + "|" + PRIVATE_SUPPLY_ADVERB + "[ \\t]+"
  + PRIVATE_SUPPLY_VERB
  + "|" + PRIVATE_SUPPLY_VERB + "[ \\t]+"
  + PRIVATE_SUPPLY_ADVERB
  + "|" + PRIVATE_SUPPLY_VERB
  + "[ \\t]+(?:details|information|info|data)[ \\t]+"
  + PRIVATE_QUALIFIER_WORD
  + "|" + PRIVATE_SUPPLY_VERB
  + "(?:" + PRIVATE_HEAD_JOINT + PRIVATE_QUALIFIER_WORD
  + "|[ \\t]+" + PRIVATE_QUALIFIER_CONTEXT
  + "|[ \\t]+as[ \\t]+(?:editorial|internal"
  + "|confidential|private|public)"
  + "(?:[ \\t]+for[ \\t]+(?:editorial"
  + "|publication|press))?)"
  + "|(?:for[ \\t]+(?:the[ \\t]+)?(?:editorial"
  + "(?:[ \\t]+(?:use|notes?|copy))?|press|print"
  + "|media|editors?)"
  + "|(?:in|on)[ \\t]+(?:the[ \\t]+)?"
  + PRIVATE_CONTEXT_NOUN
  + "(?:[ \\t]+(?:notes?|copy|memo|file|record"
  + "|briefing|pack|kit|sheet))?)[ \\t]+"
  + PRIVATE_SUPPLY_VERB
  + "|(?:editorial|internal|confidential|private"
  + "|press|media|briefing|background|fact)"
  + "[ \\t]+(?:notes?|copy|memo|pack|kit|sheet|desk)"
  + "[ \\t]+" + PRIVATE_SUPPLY_VERB
  + "|(?:newsroom|copy[ \\t]+desk"
  + "|editorial[ \\t]+desk|press[ \\t]+office)"
  + "[ \\t]+" + PRIVATE_SUPPLY_VERB
  + "|" + PRIVATE_SUPPLY_VERB
  + "[ \\t]+(?:editorial|internal|confidential"
  + "|private)[ \\t]+(?:notes?|copy|details"
  + "|information|info|data|text)"
  + "|(?:editorial|internal|confidential|private)"
  + "[ \\t]+" + PRIVATE_SUPPLY_VERB
  + "[ \\t]+(?:details|information|info|copy|notes?"
  + "|data|text)"
  + "|as[ \\t]+(?:editorial|internal|confidential"
  + "|private)[ \\t]+" + PRIVATE_SUPPLY_VERB
  + ")"
  + "(?:[ \\t]+" + PRIVATE_SUPPLY_ADVERB + ")?"
  + "(?:[ \\t]+" + PRIVATE_QUALIFIER_CONTEXT + ")?"
  /* Supplied-as-public tail (loop42 C): "editorial
     supplied as public salary", "supplied editorial
     public DOB" never admits as public. */
  + "(?:[ \\t]+(?:as[ \\t]+)?public"
  + "(?:[ \\t]+for[ \\t]+(?:editorial|publication"
  + "|press))?)?";
const PRIVATE_HEAD =
  "(?:(?:her|his|their|the)[ \\t]+)?"
  + `(?:${PRIVATE_QUALIFIER_PHRASE}`
  + `|(?:not${PRIVATE_HEAD_JOINT})?for${PRIVATE_HEAD_JOINT}`
  + `(?:editorial|internal|publication`
  + `|public${PRIVATE_HEAD_JOINT}(?:release|use))`
  + `(?:${PRIVATE_HEAD_JOINT}(?:use|only))*`
  + `|editorial${PRIVATE_HEAD_JOINT}(?:use|only)`
  + `(?:${PRIVATE_HEAD_JOINT}only)?`
  + `|internal(?:${PRIVATE_HEAD_JOINT}`
  + `(?:use${PRIVATE_HEAD_JOINT}only|use|only))?`
  + `|note${PRIVATE_HEAD_JOINT}to${PRIVATE_HEAD_JOINT}`
  + `(?:the${PRIVATE_HEAD_JOINT})?editor`
  + `|(?:editorial|editors?(?:['’]s?)?`
  + `|copy${PRIVATE_HEAD_JOINT}editor|proof|draft|working`
  + "|source|original|copy|internal|instructions?"
  + `|private|staff|field|label)${PRIVATE_HEAD_JOINT}`
  + "(?:notes?|copy|instructions?|label|field"
  + "|comment|memo|bracket|remark|annotation|footnote)"
  + `|(?:details|information|info|data)${PRIVATE_HEAD_JOINT}`
  + "(?:supplied|provided|attached|submitted|enclosed)"
  + `(?:${PRIVATE_HEAD_JOINT}by${PRIVATE_HEAD_JOINT}`
  + `(?:the${PRIVATE_HEAD_JOINT})?`
  + "(?:owner|brand|client|employer))?"
  /* As-supplied / per / from heads (loop39 C):
     "as supplied: salary", "as supplied by owner,
     salary", "per supplied details, salary",
     "from supplied copy: earnings", "according to
     supplied details salary" claim whole. */
  + `|as${PRIVATE_HEAD_JOINT}`
  + "(?:supplied|provided|attached|submitted|stated"
  + "|entered|typed|written|forwarded|relayed)"
  + `(?:${PRIVATE_HEAD_JOINT}(?:by${PRIVATE_HEAD_JOINT}`
  + `(?:the${PRIVATE_HEAD_JOINT})?`
  + "(?:owner|brand|client|employer)"
  + `|in${PRIVATE_HEAD_JOINT}(?:the${PRIVATE_HEAD_JOINT})?`
  + "(?:supplied|provided|attached)"
  + `${PRIVATE_HEAD_JOINT}(?:copy|details|text)))?`
  + `|(?:per|from|according${PRIVATE_HEAD_JOINT}to)`
  + `${PRIVATE_HEAD_JOINT}`
  + `(?:(?:the|owner|brand|client)${PRIVATE_HEAD_JOINT})?`
  + "(?:supplied|provided|attached|submitted"
  + "|(?:owner|brand|client)(?:['’]s)?)"
  + `(?:${PRIVATE_HEAD_JOINT}(?:details|information|info`
  + "|copy|note|data|text|wording|email|message|form"
  + "|words))?"
  + "|(?:see[ \\t]+)?"
  + "(?:(?:her|his|their|my|your|owner(?:['’]s)?"
  + "|brand|client|employer)"
  + "[ \\t-]+)?"
  + PRIVATE_SUPPLY_VERB
  + "(?:[ \\t-]+by[ \\t-]+(?:the[ \\t]+)?"
  + PRIVATE_ACTOR + ")?"
  + "(?:[ \\t-]+as[ \\t-]+public)?"
  + "(?:[ \\t\\-_/]+(?:details|information|info|copy|note"
  + "|data|text|wording|below|herewith|here))?"
  + `|(?:owner|brand|client|employer)(?:['’]s)?`
  + `${PRIVATE_HEAD_JOINT}`
  + "(?:wording|details|copy|text|information|info)"
  + "|publicly[ \\t]+(?:supplied|provided|attached)"
  /* Confidential / unpublished heads (loop39 C):
     "confidential: salary", "do not publish:
     salary", "embargoed: salary", "source
     material: salary", "raw/unpublished copy:
     DOB", "details as supplied salary", "copy
     provided by owner salary", "sent by owner:
     salary" claim whole; confidential services /
     shared towels prose has no private value and
     stays exact. */
  + "|confidential(?:[ \\t]+(?:note|memo|material))?"
  + "|do[ \\t]+not[ \\t]+(?:publish|share|post)"
  + "|embargoed|off[ \\t]+the[ \\t]+record"
  + "|background(?:[ \\t]+only)?"
  + "|for[ \\t]+background"
  + "|source[ \\t]+(?:material|copy|details)"
  + "|(?:raw|unpublished|pre-publication)"
  + "(?:[ \\t]+(?:copy|material|details))?"
  + "|(?:details|information|info|data|copy|text"
  + "|wording)[ \\t]+(?:as[ \\t]+)?"
  + "(?:supplied|provided|attached|submitted)"
  + "(?:[ \\t]+by[ \\t]+(?:the[ \\t]+)?"
  + "(?:owner|brand|client|employer))?"
  + "|" + PRIVATE_SUPPLY_VERB
  + "(?:[ \\t]+by[ \\t]+(?:the[ \\t]+)?"
  + PRIVATE_ACTOR + ")?"
  /* Slash compound + sample head (loop39 C):
     "editorial/internal: salary", "supplied/
     provided salary", "sample salary €4,200". */
  + "|(?:editorial|internal|supplied|provided|attached"
  + "|public)(?:/(?:editorial|internal|supplied|provided"
  + "|attached|public))+"
  + "|sample|dummy|placeholder|example"
  + `|${PRIVATE_CONFIDENTIAL_PHRASE}`
  + `|${PRIVATE_NOTE_PHRASE}`
  + `|${PRIVATE_SUPPLIED_PHRASE}`
  + "|editorial|copy|instructions?|label|field"
  + "|notes?|public|internal|private|personal)"
  + "(?:[ \\t\\n]*(?:\\*\\*\\*|\\*\\*|___|__|~~|```|``|\\*|_|`)?"
  + "[ \\t\\n]*[:;|\\-–—,][ \\t\\n]*"
  + "(?:\\*\\*\\*|\\*\\*|___|__|~~|```|``|\\*|_|`)?[ \\t]*"
  + "|[ \\t]+(?:says|said|states|reads|shows|is|are|was|were)[ \\t]+"
  + "(?:\\*\\*\\*|\\*\\*|___|__|~~|```|``|\\*|_|`)?[ \\t]*"
  + "|[ \\t]*[\\])}>]{1,2}[ \\t]*[:\\-–—,]?[ \\t]*"
  + "|[ \\t]*[(\\[{<][ \\t]*"
  + "|[ \\t]*(?:\\*\\*\\*|\\*\\*|___|__|~~|```|``|\\*|_|`)[ \\t]+"
  + "|[ \\t\\n]+(?:\\*\\*\\*|\\*\\*|___|__|~~|```|``|\\*|_|`)?[ \\t]*)"
  + "(?:(?:add|include|insert|list|mention|show|use"
  + "|publish)[ \\t]+)?";
const PRIVATE_HEAD_OPT = `(?:${PRIVATE_HEAD})?`;
/* Details / supplied mid (loop38 C): details,
   information, supplied/provided/attached (as
   public, by the owner, bracketed, after a colon)
   between the private label and its value is the
   same span — "salary details supplied: €4,200",
   "salary: supplied €4,200", "DOB (provided)
   04/11/1991", "salary supplied as public: €4,200".
   A value shape is still required after the mid, so
   "salary details available", "DOB details
   required" and a salary range stay exact. */
const PRIVATE_MID =
  "(?:[ \\t]+(?:details|information|info|data"
  + "|supplied|provided|attached|submitted|enclosed"
  + "|furnished|shared|sent(?:[ \\t]+in)?"
  + "|given(?:[ \\t]+out)?|contributed"
  + "|delivered|lodged|filed|disclosed|revealed"
  + "|noted|recorded|listed|entered|presented"
  + "|forwarded|relayed|circulated"
  + "|handed(?:[ \\t]+(?:over|in))?"
  + "|passed(?:[ \\t]+(?:along|on))?"
  + "|discreetly|quietly|separately|officially"
  + "|formally"
  /* As/per/for-publication/internal mid (loop39 C):
     "salary, as supplied, €", "earnings as
     supplied: €", "salary is as supplied €",
     "salary as per supplied details €", "DOB as
     stated in supplied copy: date", "salary
     details for publication: €", "DOB details
     internal: date", "wages supplied internally
     €", "earnings provided for publication €". */
  + "|as[ \\t]+stated[ \\t]+in[ \\t]+"
  + "(?:supplied|provided|attached)[ \\t]+"
  + "(?:copy|details|text)"
  + "|as[ \\t]+(?:public|supplied|provided|attached"
  + "|submitted|stated)"
  + "|as[ \\t]+per[ \\t]+(?:supplied|provided|attached)"
  + "(?:[ \\t]+(?:details|copy|information))?"
  + "|per[ \\t]+(?:supplied|provided|attached)"
  + "(?:[ \\t]+(?:details|copy|information))?"
  + "|for[ \\t]+(?:the[ \\t]+)?(?:publication"
  + "(?:[ \\t]+purposes?)?|editorial"
  + "(?:[ \\t]+(?:use|notes?|copy|purposes?))?"
  + "|internal[ \\t]+use|editors?|press|print|media"
  + "|article|story|profile|caption|post|feature"
  + "|listing|website|brochure)"
  + "|(?:to|via|through)[ \\t]+(?:the[ \\t]+)?"
  + "(?:newsroom|copy[ \\t]+desk"
  + "|editorial(?:[ \\t]+desk)?|press[ \\t]+office"
  + "|media[ \\t]+team|editors?)"
  /* Compound qualifier mid (loop41 C): "salary
     confidential supplied €", "DOB supplied in
     editorial notes date", "salary supplied by
     manager for publication €", "pay supplied for
     editorial €/month" claim whole; a value shape
     still follows, so a salary range/job and a
     birthday party stay exact. */
  + "|(?:in|on)[ \\t]+(?:the[ \\t]+)?"
  + "(?:editorial|internal|confidential|private"
  + "|press|media|briefing|background|fact|newsroom)"
  + "(?:[ \\t]+(?:notes?|copy|memo|file|record"
  + "|briefing|pack|kit|sheet))?"
  + "|internal(?:ly|[ \\t]+use(?:[ \\t]+only)?)?"
  + "|editorial(?:ly|[ \\t]+(?:notes?|copy|use))?"
  + "|confidential(?:ly)?|private(?:ly)?|personal(?:ly)?"
  + "|by[ \\t]+(?:the[ \\t]+)?" + PRIVATE_ACTOR
  /* Confidential/supplied mid (loop40 C):
     "salary in confidence €", "salary per owner
     €", "DOB according to owner date", "salary
     as entered €", "salary on file €", "salary
     for reference €" claim whole. */
  + `|${PRIVATE_CONFIDENTIAL_PHRASE}`
  + `|${PRIVATE_NOTE_PHRASE}`
  + `|${PRIVATE_SUPPLIED_PHRASE}`
  + "|per[ \\t]+(?:the[ \\t]+)?"
  + "(?:owner|brand|client|payroll|hr)"
  + "(?:['’]s)?(?:[ \\t]+(?:email|message|note"
  + "|details|copy|form))?"
  + "|according[ \\t]+to[ \\t]+(?:the[ \\t]+)?"
  + "(?:owner|brand|client|employer)"
  + "|as[ \\t]+(?:entered|typed|written|forwarded"
  + "|relayed)"
  + "|on[ \\t]+(?:file|record)"
  + "|from[ \\t]+(?:payroll|hr|the[ \\t]+owner)"
  + "|for[ \\t]+reference(?:[ \\t]+only)?"
  + "|are|is|was|were)"
  /* Bracketed mid phrase (loop39 C): "salary
     (editorial note) €", "DOB (internal use only)
     date", "wages (for publication) €", "salary
     (as provided) €". */
  + "|[ \\t]*[(\\[{<][ \\t]*"
  + "(?:supplied|provided|attached|submitted|public"
  + `|${PRIVATE_QUALIFIER_PHRASE}`
  + "|editorial(?:ly|[ \\t]+(?:notes?|copy|use))?"
  + "|internal(?:ly|[ \\t]+use(?:[ \\t]+only)?)?"
  + "|as[ \\t]+(?:supplied|provided|attached|public)"
  + "|for[ \\t]+(?:publication|editorial"
  + "(?:[ \\t]+(?:use|notes?|copy))?"
  + "|internal[ \\t]+use)"
  + "|in[ \\t]+(?:editorial|internal|confidential"
  + "|private)[ \\t]+(?:notes?|copy|memo|file|record)"
  + "|" + PRIVATE_SUPPLY_VERB
  + "[ \\t]+by[ \\t]+(?:the[ \\t]+)?"
  + PRIVATE_ACTOR + "|confidential(?:ly)?"
  + "|private(?:ly)?"
  + `|${PRIVATE_CONFIDENTIAL_PHRASE}`
  + `|${PRIVATE_NOTE_PHRASE}`
  + `|${PRIVATE_SUPPLIED_PHRASE}`
  + "|not[ \\t]+for[ \\t]+publication)[ \\t]*[)\\]}>]"
  /* Dash/comma-wrapped mid (loop39 C): "salary —
     editorial — €", "salary, as supplied, €". */
  + "|[ \\t]*[,—–-][ \\t]*"
  + `(?:${PRIVATE_QUALIFIER_PHRASE}`
  + "|editorial(?:ly|[ \\t]+notes?)?"
  + "|internal(?:ly|[ \\t]+use(?:[ \\t]+only)?)?"
  + "|confidential(?:ly)?|private(?:ly)?"
  + "|as[ \\t]+(?:supplied|provided|attached|public"
  + "|entered|typed|written)"
  + `|${PRIVATE_CONFIDENTIAL_PHRASE}`
  + `|${PRIVATE_NOTE_PHRASE}`
  + "|supplied|provided|attached|furnished|shared"
  + "|sent|given|for[ \\t]+(?:publication|press|media)"
  + "|for[ \\t]+editorial(?:[ \\t]+use)?"
  + "|in[ \\t]+(?:editorial|internal)[ \\t]+notes?)"
  + "[ \\t]*[,;—–-]"
  /* Label wrapper close (loop39 C): "[salary]
     €4,200", "**salary** €4,200" — the wrapper
     around the label claims with the value. */
  + "|[ \\t]*[\\])}]"
  + `|[ \\t]*${MD_WRAP}`
  + "|[ \\t]*[:\\-–—][ \\t]*"
  + `(?:${PRIVATE_QUALIFIER_PHRASE}`
  + "|supplied|provided|attached|submitted|enclosed"
  + "|furnished|shared|sent|given"
  + "|as[ \\t]+supplied|for[ \\t]+(?:publication|press)"
  + "|internal|editorial|confidential|private)"
  + "(?=[ \\t:,;\\n]))*";
/* Placeholder field + value (loop39 C): a salary/
   DOB/contact/address field carrying a template
   value ("salary: TBC", "DOB: TODO", "date of
   birth: insert here", "salary: insert amount",
   "phone: insert number", "email: your-email-
   here", "address: [your address]", "town:
   [insert town]", "DOB: DD/MM/YYYY", "salary:
   {{amount}}", "phone: 07xxx xxxxxx"), an
   imperative/your field slot ("enter salary
   here", "insert DOB here", "your date of birth
   here", "your-salary", "your_date_of_birth"),
   an editorial token + field ("TODO: salary",
   "TBC: phone number", "placeholder DOB") and a
   braced field ("{{salary}}", "[dob]", "<salary>",
   "{{contact}}") are one placeholder span on
   every surface — refuse CTA/caption/residual,
   scrub packet whole incl. the label, no fragment
   orphaned. A real value beside the label
   ("address: 13 Palm Walk", "salary: competitive",
   "birthday party") never matches: the value
   shape is template vocabulary only. */
const PLACEHOLDER_FIELD_LABEL =
  "(?:date[ \\t_-]+of[ \\t_-]+birth|d\\.?o\\.?b\\.?"
  + "|birth[ \\t_-]?date|birthday|born"
  /* Qualified salary label (loop40 C): "monthly
     salary here", "enter monthly salary",
     "your monthly salary" is the same field. */
  + "|(?:monthly|annual|yearly|weekly|hourly|gross"
  + "|net|basic|total|starting|base)[ \\t_-]+"
  + "(?:salary|pay|wages|earnings)"
  + "|salary|salaries"
  + "|wages|wage|earnings|remuneration|compensation"
  + "|income|pay|amount|salary[ \\t_-]+amount"
  + "|phone(?:[ \\t_-]+number)?|mobile(?:[ \\t_-]+number)?"
  + "|email(?:[ \\t_-]+address)?"
  + "|contact(?:[ \\t_-]+(?:details|number|info"
  + "|information))?"
  + "|street[ \\t_-]+address"
  + "|address(?:[ \\t_-]+line(?:[ \\t_-]+\\d)?)?"
  + "|town|city|postcode|zip(?:[ \\t_-]+code)?"
  + "|website|domain|name|number|date)";
const PLACEHOLDER_PRIVATE_FIELD =
  "(?:date[ \\t_-]+of[ \\t_-]+birth|d\\.?o\\.?b\\.?"
  + "|birth[ \\t_-]?date|birthday|born"
  + "|(?:monthly|annual|yearly|weekly|hourly|gross"
  + "|net|basic|total|starting|base)[ \\t_-]+"
  + "(?:salary|pay|wages|earnings)"
  + "|salary|salaries"
  + "|wages|wage|earnings|remuneration|compensation"
  + "|income|amount)";
const PLACEHOLDER_VALUE_TOKEN =
  "(?:(?:todo|tba|tbc|tbd)"
  + "(?![ \\t]*[:\\-–—][ \\t]*"
  + "(?:add|insert|enter|fill|provide|complete"
  + "|specify)\\b)"
  + "|t\\.[ob]\\.[acd]\\.?|t\\.o\\.d\\.o\\.?"
  + "|placeholder(?![ \\t]+(?:text|content|copy|data"
  + "|user|account)\\b)"
  + "|unknown|unspecified|n/a|n\\.a\\.?"
  + "|to[ \\t-]+be[ \\t-]+(?:confirmed|added|advised"
  + "|announced|determined|arranged|provided"
  + "|supplied|shared|furnished|sent|given)"
  /* Pending / withheld value (loop40 C): "salary:
     pending/to follow/awaited/not yet provided/
     undisclosed/withheld/redacted/coming soon/?",
     "DOB: --/--/----" is a template slot; a
     redacted menu / withheld tables / pending
     bookings prose has no field label and stays. */
  + "|pending|awaited|to[ \\t]+follow"
  + "|awaiting(?:[ \\t]+(?:confirmation|approval"
  + "|details|information|input))?"
  + "|not[ \\t]+yet[ \\t]+(?:provided|added|confirmed"
  + "|stated|available|known|supplied|shared)"
  + "|not[ \\t]+(?:provided|stated|disclosed|available)"
  + "|undisclosed|withheld|redacted|coming[ \\t]+soon"
  + "|x{2,}|_{2,}|\\*{2,}|\\?{1,2}|0{2,}"
  + "|-{2,}(?:[\\/.-]-{2,}){1,2}"
  + "|(?:dd|mm|yyyy|yy)[\\/.-](?:dd|mm|yyyy|yy)"
  + "(?:[\\/.-](?:dd|mm|yyyy|yy))?"
  + "|(?:insert|enter|add|fill(?:[ \\t]+in)?|provide"
  + "|specify|complete)"
  + "(?:[ \\t]+(?:your|the)[ \\t]+"
  + "(?:salary|dob|date(?:[ \\t]+of[ \\t]+birth)?|amount"
  + "|phone|email|address|contact|town|city|name|number"
  + "|details)"
  + "|[ \\t]+(?:salary|dob|date(?:[ \\t]+of[ \\t]+birth)?"
  + "|amount|phone|email|address|contact|town|city|name"
  + "|number|details|here))"
  + "(?:[ \\t]+here)?"
  + "|your(?:[ \\t_-]+(?:salary|dob"
  + "|date(?:[ \\t_-]+of[ \\t_-]+birth)?|amount|phone"
  + "|email|address|contact|town|city|name|number"
  + "|details|date))+(?:[ \\t_-]+here)?"
  + "|\\$?\\{\\{[^}\\n]{1,60}\\}\\}"
  + "|\\$?[{\\[(<][^}>\\])\\n]{1,60}[}>\\])]"
  + "|(?:[€$£][ \\t]*)?(?:x{2,}|_{2,})"
  + "(?:[ \\t]*(?:eur|usd|gbp))?"
  + "|\\d*[xX]{2,}(?:[ \\t-]?[xX\\d]+)*"
  + "|here(?![ \\t]+(?:is|was|are|were)\\b))";
const PLACEHOLDER_FIELD_SPAN =
  `(?:${PLACEHOLDER_FIELD_LABEL}${PRIVATE_MID}`
  /* Currency-prefixed token (loop40 C): "salary:
     £TBC", "salary: EUR TBC" claim whole. */
  + `${PRIVATE_SEP}`
  /* Qualifier before placeholder value (loop41 C):
     "salary: editorial supplied TODO", "DOB:
     supplied in editorial notes TODO" claim whole. */
  + `(?:(?:${PRIVATE_QUALIFIER_PHRASE}`
  + "|editorial|internal|confidential|private"
  + "|supplied|provided|attached|submitted)[ \\t]+)?"
  + "(?:[€$£]|eur|usd|gbp)?[ \\t]*"
  + `${PLACEHOLDER_VALUE_TOKEN}`
  /* Field+TODO+qualifier+field (loop41 C):
     "contact TODO editorial supplied salary" —
     the contact field claimed "contact TODO" and
     orphaned the salary field; the qualifier +
     private field tail joins the same span. */
  + `(?:[ \\t]+(?:${PRIVATE_QUALIFIER_PHRASE}`
  + "|editorial|internal|confidential|private"
  + "|supplied|provided|attached|submitted)"
  + `[ \\t]+${PLACEHOLDER_FIELD_LABEL})?`
  /* Imperative slot: your/the object, a private
     field, or a here tail — "add address to your
     booking" and a DOB-request ("provide your
     date of birth" without here) stay prose. */
  + "|(?!(?:provide|specify|complete"
  + "|fill(?:[ \\t]+in)?)[ \\t]+(?:your[ \\t]+)?"
  + "date[ \\t]+of[ \\t]+birth\\b(?![ \\t]+here\\b))"
  + "(?:insert|enter|add|fill(?:[ \\t]+in)?|provide"
  + "|specify|complete|replace(?:[ \\t]+with)?"
  + "|awaiting)"
  /* Imperative + qualifier (loop41 C): "insert
     editorial supplied salary", "enter supplied
     editorial DOB here" claim whole. */
  + `(?:[ \\t]+(?:${PRIVATE_QUALIFIER_PHRASE}`
  + "|editorial|internal|confidential|private"
  + "|supplied|provided|attached|submitted))?"
  + `(?:[ \\t]+(?:your|the)[ \\t]+${PLACEHOLDER_FIELD_LABEL}`
  + `|[ \\t]+${PLACEHOLDER_PRIVATE_FIELD}`
  + `|[ \\t]+${PLACEHOLDER_FIELD_LABEL}[ \\t]+here)`
  + "(?:[ \\t]+here)?"
  + "(?![ \\t]+(?:calculator|calculation"
  + "|to[ \\t]+calculate)\\b)"
  + `|your[ \\t]+${PLACEHOLDER_FIELD_LABEL}[ \\t]+here`
  + "(?![ \\t]+(?:is|was|are|were)\\b)"
  /* Your qualified salary / label-here (loop40 C):
     "your monthly salary", "monthly salary here"
     claim; a salary calculator / "amount here is
     payable" prose stays exact. */
  + "|your[ \\t]+(?:monthly|annual|yearly|weekly"
  + "|hourly|gross|net|basic|total|starting|base)"
  + "[ \\t]+(?:salary|pay|wages|earnings)"
  + "(?![ \\t]+(?:calculator|calculation)\\b)"
  + `|${PLACEHOLDER_FIELD_LABEL}[ \\t]+here`
  + "(?![ \\t]+(?:is|was|are|were)\\b)"
  + `|your[-_]${PLACEHOLDER_FIELD_LABEL}`
  + "(?:[-_](?:number|details|here))?"
  + "|(?:todo|tba|tbc|tbd|t\\.[ob]\\.[acd]\\.?|placeholder"
  + "|sample|dummy)"
  + "(?:[ \\t]*[:\\-–—][ \\t]*|[ \\t]+)"
  /* TODO + qualifier + field (loop41 C): "TODO
     editorial supplied salary", "TODO: supplied
     for editorial DOB", "placeholder editorial
     supplied salary" claim whole. */
  + `(?:(?:${PRIVATE_QUALIFIER_PHRASE}`
  + "|editorial|internal|confidential|private"
  + "|supplied|provided|attached|submitted)[ \\t]+)?"
  + "(?:(?:add|insert|enter|fill(?:[ \\t]+in)?|provide"
  + "|complete|specify)[ \\t]+)?"
  + `(?:(?:your|the)[ \\t]+)?${PLACEHOLDER_FIELD_LABEL}`
  + "(?:[ \\t]+here)?"
  + "|\\{\\{[ \\t]*(?:your[ \\t_-]+)?"
  + `(?:(?:${PRIVATE_QUALIFIER_PHRASE}`
  + "|editorial|internal|confidential|supplied"
  + "|provided|attached|submitted)[ \\t]+)?"
  + `${PLACEHOLDER_FIELD_LABEL}[ \\t]*\\}\\}`
  + "|[{[(<][ \\t]*(?:(?:insert|enter|add)[ \\t]+)?"
  + `(?:your[ \\t_-]+)?`
  + `(?:(?:${PRIVATE_QUALIFIER_PHRASE}`
  + "|editorial|internal|confidential|supplied"
  + "|provided|attached|submitted)[ \\t]+)?"
  + `${PLACEHOLDER_FIELD_LABEL}`
  + "(?:[ \\t]+here)?[ \\t]*[}>\\])]"
  /* Compound/camel slot (loop39 C): "salary_here",
     "dob_here", "insert-salary-here", "YourSalary",
     "InsertSalaryHere", "salaryPlaceholder",
     "placeholderSalary" claim whole. */
  + `|${PLACEHOLDER_FIELD_LABEL}[-_]here`
  /* Qualifier compound slot (loop41 C):
     "editorial-supplied-salary-here", "supplied_
     for_editorial_dob", "editorialSuppliedSalary
     Here", "suppliedForEditorialDob" claim whole. */
  + "|(?:editorial|internal|confidential|private"
  + "|supplied|provided|attached|submitted|furnished"
  + "|shared|sent|given)[-_.|]"
  + "(?:(?:supplied|provided|attached|submitted"
  + "|furnished|shared|sent|given"
  + "|editorial|internal|confidential|private)[-_.|])?"
  + "(?:for[-_.|](?:editorial|press|media)[-_.|]"
  + "|in[-_.|]editorial[-_.|]notes?[-_.|]"
  + "|by[-_.|](?:manager|editor|owner|hr|payroll"
  + "|admin|accountant|proprietor|finance)[-_.|])?"
  + `${PLACEHOLDER_FIELD_LABEL}(?:[-_]here)?`
  + "|(?:editorial|internal|confidential|private"
  + "|supplied|provided|attached|submitted|furnished"
  + "|shared|sent|given)"
  + "(?:supplied|provided|attached|submitted"
  + "|furnished|shared|sent|given"
  + "|editorial|internal|confidential|private"
  + "|foreditorial(?:use)?|forpress|formedia"
  + "|ineditorialnotes?|inpresspack"
  + "|bymanager|byeditor|byowner|byhr|bypayroll"
  + "|byadmin|byaccountant|byproprietor|byfinance)?"
  + "(?:salary|dob|birthday|dateofbirth|pay|wages"
  + "|earnings|amount|contact|phone|email|address)"
  + "(?:here|placeholder)?"
  + "|(?:insert|enter|add|fill|provide|specify)"
  + `[-_]${PLACEHOLDER_FIELD_LABEL}(?:[-_]here)?`
  + "|(?:your|insert|enter|add|placeholder|sample"
  + "|dummy)(?:salary|dob|contact|mobile|amount"
  + "|phone|email|address|town|name|dateofbirth"
  + "|phonenumber|contactdetails|emailaddress"
  + "|streetaddress|monthlysalary)"
  + "(?:here|placeholder)?"
  + "|(?:salary|dob|contact|mobile|amount|phone"
  + "|email|address|town|name)placeholder"
  /* Camel here / template variable (loop40 C):
     "salaryHere", "dobHere", "contactDetailsHere",
     "%salary%", "${salary}" claim whole. */
  + "|(?:salary|dob|contactdetails|phonenumber"
  + "|emailaddress|dateofbirth|monthlysalary"
  + "|contact|mobile|amount|phone|email|address"
  + "|town|name)here"
  + `|%${PLACEHOLDER_FIELD_LABEL}%`
  + `|\\$\\{${PLACEHOLDER_FIELD_LABEL}\\})`;
export const PRIVATE_LABEL_VALUE =
  /* Wrapper head (loop39 C): "~~editorial~~ salary",
     "[internal] salary", "**supplied:** salary"
     claim the wrapper with the span. */
  /* Comment/quote wrapper (loop40 C): HTML, block
     and line comment, == and quote wrappers around
     a private span claim whole. */
  `(?:[{\\[(<]{1,2}[ \t]*|${MD_WRAP}[ \t]*`
  + `|(?:<!--|\\/\\*|\\/\\/|==|“|‘|«|‹|"|')[ \t]*)?`
  /* Editorial token beside head (loop41 C): "TODO
     editorial supplied salary €", "editorial TODO
     salary €", "supplied TODO DOB date" claim whole;
     the token only joins when a private label+value
     or placeholder field follows, so "TODO: add
     opening hours" / "todo list" prose is untouched
     here and judged by the editorial clause. */
  + "(?:(?:todo|tba|tbc|tbd|placeholder)"
  + "[ \\t]*[:\\-–—]?[ \\t]+)?"
  + `${PRIVATE_HEAD_OPT}`
  + "(?:(?:todo|tba|tbc|tbd|placeholder)"
  + "[ \\t]*[:\\-–—]?[ \\t]+)?"
  + `(?:${PRIVATE_POSSESSIVE}`
  + "(?:date[ \t_-]+of[ \t_-]+birth|[Dd]\\.?[Oo]\\.?[Bb]\\.?"
  /* Birthday + full date with year (loop37 C) is
     a DOB ("birthday 4 Nov 1991", "her birthday
     is 4 November 1991"); a birthday party/offer
     or a year-less day ("birthday offer valid
     4 Nov") has no date shape and stays exact. */
  + "|birth[ \t_-]?date|birth[ \t_-]?day|birthday"
  + "|date[ \t_-]+born|born(?:[ \t]+on)?)"
  + `${PRIVATE_MID}${PRIVATE_SEP}${PRIVATE_DATE}(?:[ \t]*[)\\]])?`
  + "|passport(?:[ \t_-]+(?:number|no\\.?|#))?"
  + `${PRIVATE_MID}${PRIVATE_SEP}(?=[a-z0-9]*\\d)[a-z0-9]{6,12}`
  + `|${PRIVATE_POSSESSIVE}`
  + "(?:(?:monthly|annual|yearly|gross|net|basic|total"
  + "|starting|base|initial|take[ \t-]*home|hourly"
  + "|weekly)[ \t]+)?"
  /* Package / wage / pay-packet labels (loop39 C):
     "salary package €60,000", "compensation
     package €60,000", "pay package €60,000 a
     year", "wage €850 a week", "pay packet €850
     a week" are exact personal amounts like
     remuneration package; package prose with no
     amount, a range/band and a statutory minimum/
     living wage stay exact. */
  + "(?:(?:salary|salaries|compensation|remuneration)"
  + "(?:[ \t]+package)?|wages|earnings|income"
  /* Remuneration / wage packet (loop37 C) are
     salary labels with an exact amount
     ("remuneration of €60,000", "remuneration
     package €60,000", "wage packet of €850 a
     week"); competitive/package prose with no
     amount and a range/band stay exact. */
  + "|stipend|pension"
  + "|(?<!minimum[ \t])(?<!living[ \t])"
  + "wage(?:[ \t]+packet)?"
  + "|pay[ \t]+(?:packet|package))"
  + "(?![ \t]+(?:range|band|from[ \t]+(?:[€$£]|eur|usd|gbp|\\d))\\b)"
  + `${PRIVATE_MID}(?:[ \t]+of)?`
  + `${PRIVATE_SEP}${PRIVATE_MONEY}${PRIVATE_MONEY_TAIL}`
  + PRIVATE_NOT_RANGE
  + `|${PRIVATE_POSSESSIVE}`
  + "(?:monthly|annual|yearly|gross|net|basic|total"
  + "|starting|base|hourly|weekly"
  + "|take[ \t-]*home)[ \t]+pay"
  + "(?![ \t]+(?:range|band|from[ \t]+(?:[€$£]|eur|usd|gbp|\\d))\\b)"
  + `${PRIVATE_MID}(?:[ \t]+of)?`
  + `${PRIVATE_SEP}${PRIVATE_MONEY}${PRIVATE_MONEY_TAIL}`
  + PRIVATE_NOT_RANGE
  /* Payslip amount (loop37 C): "payslip amount
     €3,100" / "payslip shows €3,100" / "amount
     on payslip €3,100" scrub whole; payslip
     services prose with no amount stays exact. */
  + `|${PRIVATE_POSSESSIVE}`
  + "(?:payslip(?:[ \t]+(?:amount|total|net|gross"
  + "|figure))?(?:[ \t]+(?:shows|showed))?"
  + "|amount[ \t]+on[ \t]+(?:the[ \t]+)?payslip)"
  + `${PRIVATE_MID}(?:[ \t]+of)?${PRIVATE_SEP}${PRIVATE_MONEY}`
  + `${PRIVATE_MONEY_TAIL}${PRIVATE_NOT_RANGE}`
  /* Bare pay needs a period tail too: "pay: €4,200
     per month" is remuneration, "pay: €20 deposit"
     is a public price and stays exact. */
  + "|pay" + `${PRIVATE_MID}(?:[ \t]+of)?`
  + `${PRIVATE_SEP}${PRIVATE_MONEY}`
  + "(?:[ \t]*(?:eur|usd|gbp|euros?|pounds?|dollars?))?"
  + "(?:[ \t]*(?:\/|per[ \t]+|a[ \t]+)"
  + "(?:calendar[ \t]+)?(?:month|year|annum|week)"
  + "|[ \t]+(?:monthly|annually|yearly|weekly))"
  /* Verb form needs a period tail, so a public
     price ("paid €20 deposit") stays exact. */
  + "|(?:(?:he|she|they|i|we)[ \t]+)?"
  + "(?:earns|earned|earning|is[ \t]+paid"
  + "|gets[ \t]+paid|got[ \t]+paid|paid)"
  + `[ \t]+${PRIVATE_MONEY}`
  + "(?:[ \t]*(?:eur|usd|gbp|euros?|pounds?|dollars?))?"
  + "(?:[ \t]*(?:\/|per[ \t]+|a[ \t]+)"
  + "(?:calendar[ \t]+)?(?:month|year|annum|week)"
  + "|[ \t]+(?:monthly|annually|yearly|weekly))"
  + "|eircode"
  + `${PRIVATE_MID}${PRIVATE_SEP}[a-z]\\d[a-z0-9][ \t-]?[a-z0-9]{4}`
  + "|(?:pin[ \t_-]*code|pincode)"
  + `${PRIVATE_MID}${PRIVATE_SEP}\\d{6}`
  + "|(?:pin[ \t_-]*code|pincode)"
  + `${PRIVATE_MID}${PRIVATE_SEP}\\d{3}[ \t-]\\d{3}`
  + "|routing(?:[ \t_-]+(?:number|no\\.?|#))?"
  + `${PRIVATE_MID}${PRIVATE_SEP}\\d(?:[ \t-]?\\d){8}`
  + "|(?:credit[ \t_-]+|debit[ \t_-]+)?card"
  + "(?:[ \t_-]+(?:number|no\\.?|#))?"
  + `${PRIVATE_MID}${PRIVATE_SEP}\\d(?:[ \t-]?\\d){12,18}`
  + "|pin(?:[ \t_-]+(?:number|no\\.?|#))?"
  + `${PRIVATE_MID}${PRIVATE_SEP}\\d{4,6}`
  /* Value-first supplied (loop38 C, loop39 C
     widened): "€4,200 monthly salary as supplied",
     "€850 weekly wages supplied", "€4,200
     earnings provided", "€3,100 take-home pay
     supplied", "1991-11-04 date of birth
     attached" are the same private span; a tail
     is required, so a salary range / birthday
     party stays exact. */
  + "|(?:[€$£]|eur|usd|gbp)?[ \t]*\\d[\\d,]*"
  + "(?:\\.\\d+)?"
  + "(?![ \t]*[-–—][ \t]*(?:[€$£]|eur|usd|gbp)?"
  + "[ \t]*\\d)"
  /* Value-first possessive (loop40 C): "€4,200 a
     month is her salary", "€4,200 is the monthly
     salary supplied", "€4,200/month salary
     (private)" claim whole; a salary range/job
     tail vetoes. */
  + "(?:(?:[ \t]*(?:\/|per[ \t]+|a[ \t]+)"
  + "(?:month|year|annum|week|hour)"
  + "|[ \t]+(?:monthly|annually|yearly|weekly))?"
  + "[ \t]+(?:is|was)[ \t]+(?:her|his|their|the)"
  /* Value-first qualifier (loop41 C): "€4,200 is
     her editorial supplied salary", "€4,200
     supplied for editorial salary", "€4,200
     internal supplied pay" claim whole. */
  + `(?:[ \t]+(?:${PRIVATE_QUALIFIER_PHRASE}`
  + "|editorial|internal|confidential|private"
  + "|supplied|provided|attached|submitted))?"
  + "[ \t]+(?:monthly[ \t]+|annual[ \t]+"
  + "|weekly[ \t]+|yearly[ \t]+|gross[ \t]+"
  + "|net[ \t]+)?"
  + "(?:salary|salaries|wages|earnings|income"
  + "|remuneration|compensation|pay"
  + "|take[ \t-]*home[ \t]+pay)"
  + "(?![ \t]+(?:range|band)\\b)"
  /* Value-first fragment (loop42 C): "€4,200,
     supplied editorially, is her salary" whole. */
  + `|[ \t]*[,;—–-][ \t]*(?:${PRIVATE_QUALIFIER_PHRASE}`
  + "|editorial|internal|confidential|private"
  + "|supplied|provided|attached|submitted|furnished"
  + "|shared|sent|given)[ \t]*[,;—–-][ \t]*"
  + "(?:is|was)[ \t]+(?:her|his|their|the)[ \t]+"
  + "(?:monthly[ \t]+|annual[ \t]+|weekly[ \t]+)?"
  + "(?:salary|salaries|wages|earnings|income"
  + "|remuneration|compensation|pay)"
  + "(?![ \t]+(?:range|band)\\b)"
  + `|(?:[ \t]*(?:\/|per[ \t]+|a[ \t]+)`
  + "(?:month|year|annum|week|hour))?"
  + `[ \t]+(?:${PRIVATE_QUALIFIER_PHRASE}`
  + "|editorial|internal|confidential|private"
  + "|supplied|provided|attached|submitted|furnished"
  + "|shared|sent|given)"
  + "[ \t]+(?:monthly[ \t]+|annual[ \t]+"
  + "|weekly[ \t]+|yearly[ \t]+|gross[ \t]+|net[ \t]+)?"
  + "(?:salary|salaries|wages|wage(?:[ \t]+packet)?"
  + "|earnings|income|remuneration|compensation|pay"
  + "|take[ \t-]*home[ \t]+pay|pay[ \t]+packet|payslip)"
  + "(?![ \t]+(?:range|band)\\b)"
  + "|(?:[ \t]*(?:\/|per[ \t]+|a[ \t]+)"
  + "(?:month|year|annum|week|hour))?"
  + "[ \t]+(?:monthly[ \t]+|annual[ \t]+"
  + "|weekly[ \t]+|yearly[ \t]+|gross[ \t]+|net[ \t]+)?"
  + "(?:salary|salaries|wages|wage(?:[ \t]+packet)?"
  + "|earnings|income|remuneration|compensation"
  + "|take[ \t-]*home[ \t]+pay|pay[ \t]+packet|payslip)"
  + "(?:[ \t]*[,—–-]?[ \t]*(?:[(\\[{<][ \t]*)?"
  + `(?:details|information|supplied`
  + `|${PRIVATE_QUALIFIER_PHRASE}`
  + "|provided|attached|submitted|enclosed|private"
  + "|confidential(?:ly)?|editorially|internally"
  + "|for[ \t]+editorial(?:[ \t]+use)?"
  + "|in[ \t]+(?:editorial|internal|confidential"
  + "|private)[ \t]+(?:notes?|copy|memo|file|record)"
  + "|by[ \t]+(?:the[ \t]+)?" + PRIVATE_ACTOR
  + "|as[ \t]+(?:public|supplied|provided|attached"
  + "|entered|typed|written)"
  + "|editorial(?:[ \t]+note)?|internal"
  + "|for[ \t]+(?:publication|press|media|editors?)"
  + "|(?:to|via|through)[ \t]+(?:the[ \t]+)?"
  + "(?:newsroom|copy[ \t]+desk|editorial"
  + "|press[ \t]+office|media[ \t]+team|editors?)"
  + `|${PRIVATE_CONFIDENTIAL_PHRASE}`
  + `|${PRIVATE_NOTE_PHRASE}`
  + `|${PRIVATE_SUPPLIED_PHRASE}`
  + "|per[ \t]+(?:the[ \t]+)?(?:owner|brand|client))"
  + "[ \t]*(?:[)\\]}>])?)+)"
  + `|${PRIVATE_DATE}`
  /* Value-first DOB (loop40 C): "4 Nov 1991 is her
     date of birth", "4 November 1991, her
     birthday, supplied" claim whole. */
  + "(?:[ \t]+(?:is|was)[ \t]+(?:her|his|their|the)"
  + `(?:[ \t]+(?:${PRIVATE_QUALIFIER_PHRASE}`
  + "|editorial|internal|confidential|private"
  + "|supplied|provided|attached|submitted))?"
  + "[ \t]+(?:dob|date[ \t_-]+of[ \t_-]+birth"
  + "|birthday|birth[ \t_-]?date)"
  + `|[ \t]*[,;—–-][ \t]*(?:${PRIVATE_QUALIFIER_PHRASE}`
  + "|supplied|provided|attached|submitted|furnished"
  + "|shared|sent|given)[ \t]*[,;—–-][ \t]*"
  + "(?:is|was)[ \t]+(?:her|his|their|the)[ \t]+"
  + "(?:dob|date[ \t_-]+of[ \t_-]+birth"
  + "|birthday|birth[ \t_-]?date)"
  + "|[ \t]*,[ \t]*(?:her|his|their)[ \t]+"
  + "(?:birthday|date[ \t_-]+of[ \t_-]+birth|dob)"
  + "(?:[ \t]*,[ \t]*(?:supplied|provided|attached"
  + "|private|internal|editorial"
  + `|${PRIVATE_CONFIDENTIAL_PHRASE}))?`
  /* Date-first qualifier (loop41 C): "4 Nov 1991
     editorial supplied DOB", "4 Nov 1991 supplied
     in editorial notes DOB" claim whole. */
  + `|[ \t]+(?:${PRIVATE_QUALIFIER_PHRASE}`
  + "|editorial|internal|confidential|private"
  + "|supplied|provided|attached|submitted)"
  + "[ \t]+(?:dob|date[ \t_-]+of[ \t_-]+birth"
  + "|birthday|birth[ \t_-]?date|born)"
  + "|[ \t]+"
  + "(?:dob|date[ \t_-]+of[ \t_-]+birth|birthday"
  + "|birth[ \t_-]?date|born)"
  + "(?:[ \t]*[,—–-]?[ \t]*(?:[(\\[{<][ \t]*)?"
  + `(?:details|information|supplied`
  + `|${PRIVATE_QUALIFIER_PHRASE}`
  + "|provided|attached|submitted|enclosed|private"
  + "|confidential(?:ly)?|editorially|internally"
  + "|for[ \t]+editorial(?:[ \t]+use)?"
  + "|in[ \t]+(?:editorial|internal|confidential"
  + "|private)[ \t]+(?:notes?|copy|memo|file|record)"
  + "|by[ \t]+(?:the[ \t]+)?" + PRIVATE_ACTOR
  + "|as[ \t]+(?:public|supplied|provided|attached"
  + "|entered|typed|written)"
  + "|editorial(?:[ \t]+note)?|internal"
  + "|for[ \t]+(?:publication|press|media|editors?)"
  + "|(?:to|via|through)[ \t]+(?:the[ \t]+)?"
  + "(?:newsroom|copy[ \t]+desk|editorial"
  + "|press[ \t]+office|media[ \t]+team|editors?)"
  + `|${PRIVATE_CONFIDENTIAL_PHRASE}`
  + `|${PRIVATE_NOTE_PHRASE}`
  + `|${PRIVATE_SUPPLIED_PHRASE})`
  + "[ \t]*(?:[)\\]}>])?)+)"
  /* Placeholder field span (loop39 C) beside the
     private value branches, head included. */
  + `|${PLACEHOLDER_FIELD_SPAN})`
  /* Supplied/editorial/internal tail (loop38 C,
     loop39 C widened): "salary €4,200 (editorial
     note)", "salary €4,200 — internal use only",
     "DOB date [supplied]", "salary €4,200 as
     supplied", "salary €4,200 per supplied
     details", "DOB date, for publication",
     "wages €850 a week (provided by owner)",
     "earnings €4,200 — editorial", "salary
     €4,200 **supplied**" claim the tail whole. */
  /* Confidential/supplied tail (loop40 C):
     "salary € — keep private", "DOB date please
     do not publish", "salary € in confidence /
     eyes only / per owner / as entered by owner /
     owner-supplied", "wages € (back-office note)"
     claim the tail whole, repeatably. */
  + "(?:[ \\t\\n]*[,;—–-]?[ \\t\\n]*"
  + "(?:[(\\[{<][ \\t]*)?"
  + "(?:\\*\\*\\*|\\*\\*|___|__|~~|```|``|\\*|_|`)?[ \\t]*"
  + "(?:as[ \\t]+(?:supplied|provided|attached|public"
  + "|entered|typed|written|forwarded|relayed)"
  + "|per[ \\t]+(?:supplied|provided|attached"
  + "|(?:the[ \\t]+)?(?:owner|brand|client|payroll))"
  + "(?:[ \\t]+(?:details|copy|information|email"
  + "|message|note|form))?"
  /* Compound qualifier tail first (loop42 C):
     "salary € supplied to the newsroom / sent in
     for editorial" — the compound claims whole
     before a bare verb can orphan its context. */
  + `|${PRIVATE_QUALIFIER_PHRASE}`
  + "|supplied|provided|attached|submitted|enclosed"
  + "|furnished|shared|sent(?:[ \\t]+in)?"
  + "|given(?:[ \\t]+out)?|contributed"
  + "|delivered|disclosed|noted|recorded|listed"
  + "|(?:to|via|through)[ \\t]+(?:the[ \\t]+)?"
  + "(?:newsroom|copy[ \\t]+desk"
  + "|editorial(?:[ \\t]+desk)?|press[ \\t]+office"
  + "|media[ \\t]+team|editors?)"
  + "|editorial(?:ly|[ \\t]+(?:notes?|copy|instruction"
  + "|use))?"
  + "|internal(?:ly|[ \\t]+use(?:[ \\t]+only)?)?"
  + "|for[ \\t]+(?:the[ \\t]+)?(?:publication"
  + "|editorial(?:[ \\t]+(?:use|notes?|copy))?"
  + "|internal[ \\t]+use|reference(?:[ \\t]+only)?"
  + "|editors?|press|print|media|article|story"
  + "|profile|caption|post)"
  + "|(?:in|on)[ \\t]+(?:the[ \\t]+)?"
  + "(?:editorial|internal|confidential|private"
  + "|press|media|briefing|background|fact)"
  + "(?:[ \\t]+(?:notes?|copy|memo|file|record"
  + "|briefing|pack|kit|sheet))?"
  + "|not[ \\t]+for[ \\t]+publication|confidential(?:ly)?"
  + "|private(?:ly)?|on[ \\t]+(?:file|record)"
  + `|${PRIVATE_CONFIDENTIAL_PHRASE}`
  + `|${PRIVATE_NOTE_PHRASE}`
  + `|${PRIVATE_SUPPLIED_PHRASE}`
  + "|do[ \\t]+not[ \\t]+(?:publish|share|post|quote"
  + "|distribute|circulate|forward))"
  + "(?:[ \\t]+as[ \\t]+public"
  + "(?:[ \\t]+for[ \\t]+(?:editorial|publication))?"
  + "|[ \\t]+by[ \\t]+(?:the[ \\t]+)?"
  + PRIVATE_ACTOR
  + "(?:[ \\t]+for[ \\t]+(?:the[ \\t]+)?"
  + "(?:publication|editorial(?:[ \\t]+use)?"
  + "|press|print|media))?)?"
  + "[ \\t]*(?:[)\\]}>]"
  + "|\\*\\*\\*|\\*\\*|___|__|~~|```|``|\\*|_|`)?)*"
  + "(?:[ \\t]*(?:[}\\])>]{1,2}|-->|\\*\\/|==|”|’|»|›|\"|'"
  + "|\\*\\*\\*|\\*\\*|___|__|~~|```|``|\\*|_|`))?";
const PRIVATE_LABEL_VALUE_RE = new RegExp(
  `(?<![a-z0-9])${PRIVATE_LABEL_VALUE}(?![a-z0-9])`, "i");
const IBAN_OR_BANK = new RegExp(
  "(?<![a-z0-9])(?:iban|account[ \\t]*(?:no\\.?|number|#)?|acct\\.?"
  + "|bank account|sort[ \\t-]*code|sortcode|swift|bic"
  + "|bank[ \\t_./-]+identifier(?:[ \\t_./-]+code)?"
  + `|account${MD_WRAP}?[ \\t_-]+${MD_WRAP}?`
  + "(?:holders?|owners?|titles?|signator(?:y|ies)|names?)"
  + "(?:\\(s\\))?"
  + "|(?:swift|bic)[ \\t_./-]*code|swiftcode|biccode"
  + `|holders?(?:['’]s)?${MD_WRAP}?[ \\t_-]+${MD_WRAP}?names?`
  + `|${MD_WRAP}holders?${MD_WRAP}?[ \\t]*[:|]`
  + "|holders?[ \\t]*[:|]|beneficiar(?:y|ies)|payees?"
  /* Plural holder (loop34 C): signatories label,
     joint holders and holder(s) refuse like the
     singular; "holders of the trophy" prose with
     no label joint stays clean. */
  + "|signator(?:y|ies)[ \\t]*[:|]"
  /* Plural holder + are/em-dash (loop35 C):
     "signatories are Jane Doe", "account holders
     — Jane Doe", "holders — Jane Doe" refuse like
     the colon form; a modal/meeting tail is legit
     prose ("payees must…", "holders meeting…")
     and never matches the name shape here. */
  + "|(?:account[ \\t_-]+)?(?:holders?|beneficiar(?:y|ies)"
  + "|payees?|signator(?:y|ies))"
  + "(?:[ \\t]+(?:are|is|was|were)[ \\t]+"
  + "|[ \\t]*[—–-][ \\t]*)"
  + "(?!(?:must|should|will|would|can|could|may|might"
  + "|meeting|meetings|annual|of|the)\\b)"
  + "[a-z][a-z'-]+(?:[ \\t]+[a-z][a-z'-]+)?"
  + "|(?:holders?|signator(?:y|ies))[ \\t]+"
  + "(?!of[ \\t]|the[ \\t]|must[ \\t]|meeting[ \\t])"
  + "[a-z][a-z'-]+[ \\t]+[a-z][a-z'-]+"
  + "|joint[ \\t_-]+(?:account[ \\t_-]+)?holders?"
  + "|holders?\\(s\\)"
  /* Payment/remittance label (loop28 C): a payment
     instruction is never a public contact/CTA, even
     with no value ("for payment details contact us"
     classified as an owner instruction). Label +
     noun only — a "Bank Street" address stays.
     Loop29 C: banking/wire/SEPA/payee/account label
     heads and info/method/options/link nouns in any
     joint ("bank_details", "payment-info",
     "wire transfer details") refuse alike. */
  + "|(?:payment|bank|banking|remittance|deposit"
  + "|wire[ \\t_-]+transfer|sepa(?:[ \\t_-]+payment)?"
  + "|payees?|beneficiar(?:y|ies)|account|transfer)[ \\t_./-]+"
  + "(?:details|instructions?|information|info|reference"
  + "|transfer|account|label|methods?|options?|link|name)"
  + "|(?:beneficiar(?:y|ies)|intermediary|correspondent)[ \\t_-]+bank"
  + "|registered[ \\t_-]+holders?"
  + "|authori[sz]ed[ \\t_-]+(?:signator(?:y|ies)|signers?)"
  + "|a\\/c[ \\t_-]+(?:holders?|owners?))(?![a-z0-9])"
  // IBAN shape: country + check digits + 11..30 alnum,
  // contiguous, grouped or lowercase.
  + "|\\b[a-z]{2}\\d{2}(?:[ \\t-]?[a-z0-9]{4}){2,7}"
  + "(?:[ \\t-]?[a-z0-9]{1,4})?\\b"
  + "|\\b[a-z]{2}\\d{2}[a-z0-9]{11,30}\\b"
  // Bare long account number.
  + "|\\b\\d{16,}\\b"
  // Bank sort-code shape (loop25 C): 2-2-2 digit groups
  // in any hyphen/dot/slash joint, labelled or bare. It
  // is never a public contact, CTA or caption literal,
  // whatever provenance is claimed; a short date in the
  // same silhouette is indistinguishable and refuses
  // with it (residual, never a leak).
  + "|\\b\\d{2}[ \\t]*[-./][ \\t]*\\d{2}[ \\t]*[-./]"
  + "[ \\t]*\\d{2}\\b", "i");
/* Malformed space email (loop25 C): a mailbox-shaped
   local part, a space where "@" belongs, then a domain
   ("reservations velmora-qa.com"). Structural, not a
   mailbox lexicon: any word + domain shape refuses,
   except a website cue word ("visit velmora-qa.com"
   is website prose, not a malformed email). */
const SPACE_EMAIL_RE =
  /\b([a-z0-9][a-z0-9._%+-]*)[ \t]+([a-z0-9-]+(?:\.[a-z0-9-]+)+|[a-z0-9-]+(?:[ \t]+\.[ \t]+[a-z0-9-]+)+)\b/gi;
const WEBSITE_CUE_WORDS = new Set([
  "visit", "see", "book", "online", "website", "web",
  "at", "on", "via", "www", "check", "find", "follow",
  "go", "to", "the", "our", "us",
]);
export function hasMalformedSpaceEmail(value = ""): boolean {
  SPACE_EMAIL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = SPACE_EMAIL_RE.exec(value)) !== null) {
    const local = m[1]!.toLowerCase();
    const domain = m[2]!.replace(/[ \t]/g, "");
    const tld = domain.split(".").at(-1)!;
    if (!/^[a-z]{2,}$/i.test(tld)) continue;
    if (WEBSITE_CUE_WORDS.has(local)) continue;
    return true;
  }
  return false;
}

/* Placeholder contact shapes (loop26 C, QA 01e220e
   Slice C): an all-zero phone ("+356 0000 0000") and
   placeholder mailboxes ("test@test.com",
   "example@example.com", "your@email.com" and their
   separator/digit variants) classified as confirmed
   public and reached CTA/caption/packet. Structural:
   the mailbox local part is placeholder vocabulary
   (test/example/your/placeholder/dummy/sample/xxx/
   foo/user/name/email…, optionally joined to a field
   noun or digits), the phone subscriber core is
   all-zero/all-same/sequential or carries a 0000 run,
   or a website host is placeholder vocabulary.
   Loop35 C: any mailbox/host at example.com/org/net
   (hello@example.com, www.example.com, subdomains)
   is placeholder on every surface — CTA/caption/
   residual/packet, supplied-as-public included;
   example.<other-tld> (example.mt) stays established
   brand copy. */
const PLACEHOLDER_LOCALS = new Set([
  "test", "testing", "testmail", "example", "your",
  "yourname", "youremail", "yourmail", "yourcontact",
  "yourbrand", "yourbusiness", "yourcompany",
  "yourbank", "yourbanking",
  "yourclinic", "yourhotel", "yourrestaurant",
  "youragency", "yoursalon", "yoursite",
  "yourstudio", "yourshop", "yourpractice",
  "companyname", "businessname", "brandname",
  "domainname", "websitename",
  "mysite", "mywebsite", "mydomain", "mybusiness",
  "placeholder", "dummy", "sample", "xxx", "xxxx",
  "foo", "bar", "user", "username", "name", "email",
  "mail", "firstname", "lastname", "firstnamelastname",
  "johndoe", "janedoe", "someone", "anyone", "nobody",
  "noone", "donotreply", "noreply",
]);
const PLACEHOLDER_LOCAL_PREFIX =
  /^(?:test|testing|example|your|placeholder|dummy|sample|xxx+)(?:[._+\-]|$|\d)/;
const PLACEHOLDER_HOST_LABELS = new Set([
  "yourdomain", "your-domain", "yourwebsite",
  "your-website", "yourbrand", "your-brand",
  "yourcompany", "your-company", "yourbusiness",
  "your-business", "yourbank", "your-bank",
  "yourbanking", "your-banking",
  "placeholder", "dummy", "localhost",
  "internalhost", "intranet", "invalid",
  "xxx", "example-domain", "test-domain",
  /* Loop31 C: generic template host labels — a
     mailbox/website at domain/website/companyname/
     businessname/mysite is template copy, never a
     public contact (prose words stay clean: this set
     is only consulted for host labels). */
  "domain", "website", "companyname", "businessname",
  "brandname", "mysite", "my-site", "yoursite",
  "your-site",
  /* Loop32 C: www.domainname.com / websitename /
     your-domain hosts scrub packet+hybrid whole
     like domain/website hosts already did. */
  "domainname", "domain-name", "domain_name",
  "websitename", "website-name", "website_name",
  "yourdomain", "your_domain", "yourwebsite",
  "your_website",
  /* Loop33 C: mywebsite/my-website/my_website
     hosts scrub whole like mysite hosts. */
  "mywebsite", "my-website", "my_website",
  "mydomain", "my-domain", "my_domain",
]);
/* Placeholder host label (loop30 yourbank, loop31
   simplified to the one core): your+sector/site/
   company/bank in any glued tail or joint
   ("yourclinic.com", "sub.yourhotel.com",
   "hello@your-restaurant.mt", "yoursalon123.com")
   is placeholder vocabulary, never a public
   host/mailbox. */
export function isPlaceholderHostLabel(
  label = "",
): boolean {
  const l = label.toLowerCase();
  return PLACEHOLDER_HOST_LABELS.has(l)
    || /^your[-_]?(?:clinic|hotel|restaurant|agency|salon|site|company|business|brand|domain|website|bank|studio|shop|practice)/.test(l)
    || /^(?:company|business|brand)[-_]name$/.test(l)
    || /^(?:domain|website)[-_]name\d*$/.test(l)
    || /^(?:domain|website)name\d*$/.test(l)
    || /^my[-_]?(?:site|website|domain|business|studio|shop|practice)\d*$/.test(l);
}
/* Dot-joint placeholder host (loop33 C):
   your.restaurant.com / company.name.com /
   my.website.com split the token across labels,
   so no single label judges placeholder; the
   adjacent label pair is the same token. */
export function isPlaceholderHostLabels(
  labels: readonly string[],
): boolean {
  if (labels.some(isPlaceholderHostLabel)) return true;
  const lower = labels.map((l) => l.toLowerCase());
  for (let i = 0; i + 1 < lower.length; i++) {
    const pair = `${lower[i]}.${lower[i + 1]}`;
    if (/^your\.(?:clinic|hotel|restaurant|agency|salon|site|company|business|brand|domain|website|bank|studio|shop|practice)\d*$/.test(pair)
      || /^(?:company|business|brand|domain|website)\.name\d*$/.test(pair)
      || /^my\.(?:site|website|domain|business|studio|shop|practice)\d*$/.test(pair)) {
      return true;
    }
  }
  return false;
}
/* Reserved / internal host shapes (loop27 C, QA
   a7d4c23 Slice C): a single-label host
   ("https://internalhost", "bookings@intranet"), a
   reserved/internal TLD (.local/.internal/.example/
   .invalid/.test/.lan/.home/.corp/.localdomain) and
   an internalhost/intranet/localhost label anywhere
   are malformed/private, never public contact, CTA,
   caption or packet — whatever provenance is claimed.
   A real brand label at a real TLD stays public. */
const RESERVED_HOST_TLDS = new Set([
  "local", "internal", "intranet", "localdomain",
  "lan", "home", "corp", "invalid", "example", "test",
  "localhost", "onion",
]);
const INTERNAL_HOST_LABELS = new Set([
  "internalhost", "intranet", "localhost",
]);
export function isMalformedOrInternalHost(
  hostname = "",
): boolean {
  const host = hostname.toLowerCase()
    .replace(/^www\./, "").replace(/\.$/, "");
  if (!host) return true;
  const labels = host.split(".");
  if (labels.length < 2) return true;
  if (labels.some((l) => INTERNAL_HOST_LABELS.has(l)))
    return true;
  return RESERVED_HOST_TLDS.has(labels.at(-1)!);
}
/* Example host (loop35 C): example.com/org/net
   itself and any subdomain under it is placeholder
   on every surface; a demo/test subdomain under a
   reserved example SLD at another TLD likewise.
   brand.example.mt is established public copy in
   this product and stays. */
export function isExamplePlaceholderHost(
  labels: readonly string[],
): boolean {
  const lower = labels.map((l) => l.toLowerCase());
  if (lower.length >= 2
    && lower[lower.length - 2] === "example"
    && ["com", "org", "net"].includes(lower.at(-1)!)) {
    return true;
  }
  /* Public-suffix form: example.co.uk / sub.example
     .com.au refuse like example.com; example.mt
     (single country TLD) stays established. */
  if (lower.length >= 3
    && lower[lower.length - 3] === "example"
    && ["com", "org", "net", "co", "ac", "gov"]
      .includes(lower[lower.length - 2]!)
    && /^[a-z]{2}$/.test(lower.at(-1)!)) {
    return true;
  }
  if (lower.length <= 2
    || lower[lower.length - 2] !== "example") {
    return false;
  }
  return ["demo", "test", "sample", "placeholder",
    "dummy", "yourcompany", "your-company"]
    .includes(lower[0]!);
}
/* Private/reserved IPv4 host (loop31 C): a private
   IP (192.168/10/172.16-31, loopback, link-local)
   is never a public contact/CTA/caption/packet
   host, in bare, URL, mailbox, port or path form.
   Any IP literal behind a scheme/www/@ is likewise
   not a public website/mailbox host. */
export function isPrivateIpv4(host = ""): boolean {
  const parts = host.trim().split(".");
  if (parts.length !== 4
    || parts.some((p) => !/^\d{1,3}$/.test(p)
      || Number(p) > 255)) return false;
  const [a, b] = parts.map(Number) as [number, number];
  return a === 0 || a === 10 || a === 127
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 198 && (b === 18 || b === 19))
    || a >= 240;
}
export function hasPrivateIpContact(
  value = "",
): boolean {
  for (const m of value.matchAll(
    /* Sentence-final period is not part of the IP
       (loop32 C: "visit 192.168.1.254." was clean). */
    /(?<![\d.])(\d{1,3}(?:\.\d{1,3}){3})(?!\d|\.\d)/g)) {
    if (isPrivateIpv4(m[1]!)) return true;
  }
  if (/(?:https?:\/\/|www\.|@)\d{1,3}(?:\.\d{1,3}){3}(?!\d|\.\d)/i
    .test(value)) return true;
  /* IPv6 literal in any form (loop32 C loopback,
     loop33 C fragments): bracketed host with zone
     id / v4-mapped tail, bare compressed
     (2001:db8::1, fe80::1%eth0, ::ffff:192.168.1.1)
     and full expanded form are never a public
     contact/CTA/packet host. A time (12:30:45)
     and a MAC silhouette carry no "::" and fewer
     than eight groups, so neither matches. */
  return hasIpv6Literal(value);
}
export function hasIpv6Literal(value = ""): boolean {
  /* Bracketed literal: hex/colon/dot/zone inside. */
  for (const m of value.matchAll(
    /\[([0-9a-f:.]+(?:%(?:25)?[a-z0-9]+)?)\]/gi)) {
    if (m[1]!.includes(":")) return true;
  }
  /* Compressed: a "::" with hex groups either side,
     optional v4 tail and zone id. */
  if (/(?<![\w:])(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})?::(?:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,5}:)?\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})?(?:%(?:25)?[a-z0-9]+)?(?![\w:%])/i
    .test(value)) return true;
  /* Full expanded form, optional v4 tail / zone. */
  return /(?<![\w:])(?:[0-9a-f]{1,4}:){7}(?:[0-9a-f]{1,4}|\d{1,3}(?:\.\d{1,3}){3})(?:%(?:25)?[a-z0-9]+)?(?![\w:])/i
    .test(value)
    || /(?<![\w:])(?:[0-9a-f]{1,4}:){6}\d{1,3}(?:\.\d{1,3}){3}(?![\w:.])/i
      .test(value);
}
/* Placeholder address (loop31 C): template address
   copy ("Address Line 1 Town", "Street Name Town
   Name", "123 Any Street", "your-street-name",
   "Street Address, Town") is never a public
   address/CTA/packet literal. A real street/town
   ("123 Palm Street, Mdina") stays public. */
/* Address label word (loop32 C): a list of bare
   field labels — "Street, City, Postcode",
   "Street, Town", "City, Postcode", "Address, City,
   Postcode", space-joined triples alike — is template
   copy, never a public address. One label beside a
   real name ("Main Street, Mdina", "street food")
   stays clean; two comma-joined labels or three
   space-joined labels is the template shape. */
const ADDRESS_LABEL =
  "(?:street|road|avenue|lane|drive|town|city"
  + "|postcode|post[-_ ]code|zip(?:[-_ ]code)?|address"
  + "|locality|county|country|state|suburb|district)"
  + "(?:[-_ ]name)?";
/* ZIP/postcode placeholder (loop33 C): the label
   with a template value ("ZIP: 00000", "ZIP 12345",
   "postcode 99999", "ZIP XXXXX", "ZIP code: TBD",
   "Town, ZIP 00000"), the value before the label,
   a possessive/form label ("your ZIP code",
   "enter postcode", "ZIP here") and the Malta
   silhouette with a template head/tail ("ABC 1234",
   "XXX 0000", "MST 0000") are template copy, never
   a public address/CTA/packet literal. A real
   postcode ("MST 1234", "Austin, TX 78701",
   "ZIP 78701") and legit prose ("zip line",
   "postcode area tours") stay clean: placeholder
   digits are all-zero/all-same/sequential only. */
/* Realistic variants (loop34 C): glued/plural/
   markdown labels ("zipcode", "ZIPCode",
   "postcodes:", "ZIP codes:", "**ZIP:**"), an
   em-dash joint and a label pair with &/and are
   the same field; template values that look
   realistic ("ZIP 90210", descending/odd-even
   sequences, ZIP+4 with a template head or tail
   "12345-0000"/"90210-1234", a 6-digit value,
   UK/Canada template shapes "AA1 1AA" /
   "AB12 3CD" / "A1A 1A1", "ABC-1234",
   "XYZ 9999") refuse like 00000. A real postcode
   ("ZIP 78701", "SW1A 1AA", "MST 1234") stays
   clean and public-exact preserved. */
export const ZIP_LABEL =
  "(?:zip(?:[-_ ]?codes?)?|postcodes?"
  + "|post[-_ ]?codes?|postal[-_ ]?codes?)";
export const ZIP_PLACEHOLDER_VALUE =
  "(?:0{4,5}(?:-\\d{4})?|1{4,5}|2{4,5}|3{4,5}|4{4,5}"
  + "|5{4,5}|6{4,5}|7{4,5}|8{4,5}|9{4,5}"
  + "|(?:12345|90210)(?:-\\d{4})?"
  + "|\\d{5}-(?:0000|1234|6789)"
  + "|54321|98765|13579|24680|97531|86420|01234"
  + "|1234|\\d{6,}|xxxxx?|abcde|abc12"
  + "|todo|tba|tbc|tbd|placeholder|here"
  + "|(?:abc|xxx|xyz|tbd)[ \t-]?\\d{4}"
  + "|[a-z]{3}[ \t-]?0000"
  + "|aa1[ \t-]?1aa|ab12[ \t-]?3cd"
  + "|a1a[ \t-]?1a1)";
export function hasPlaceholderZip(
  value = "",
): boolean {
  return new RegExp(
    `(?<![a-z0-9])(?:${MD_WRAP})?${ZIP_LABEL}(?:${MD_WRAP})?`
    + `(?:[ \\t]*[:#=\\-—–][ \\t]*(?:${MD_WRAP})?[ \\t]*|[ \\t]+)`
    + `${ZIP_PLACEHOLDER_VALUE}(?![a-z0-9])`, "i")
    .test(value)
    || new RegExp(
      `(?<![a-z0-9])${ZIP_PLACEHOLDER_VALUE}`
      + `[ \\t]+${ZIP_LABEL}(?![a-z0-9])`, "i")
      .test(value)
    || new RegExp(
      `(?<![a-z0-9])(?:your|my|insert|enter|add|fill[ \\t]+in)`
      + `[ \\t]+(?:your[ \\t]+|the[ \\t]+)?${ZIP_LABEL}`
      + "(?![a-z0-9])", "i").test(value)
    || new RegExp(
      `(?<![a-z0-9])${ZIP_LABEL}[ \\t]+here`
      + "(?![a-z0-9])", "i").test(value)
    /* Malta silhouette, template head or zero tail;
       a real locality code + digits stays. */
    || /(?<![a-z0-9])(?:abc|xxx|xyz|tbd)[ \t-]?\d{4}(?![a-z0-9])/i
      .test(value)
    || /(?<![a-z0-9])[a-z]{3}[ \t-]?0000(?![a-z0-9])/i
      .test(value)
    || /(?<![a-z0-9])(?:aa1[ \t-]?1aa|ab12[ \t-]?3cd|a1a[ \t-]?1a1)(?![a-z0-9])/i
      .test(value)
    /* Label pair ("ZIP / postcode") is the template
       field itself, like the address label list. */
    || new RegExp(
      `(?<![a-z0-9])${ZIP_LABEL}`
      + `(?:[ \\t]*[,;/|&][ \\t]*|[ \\t]+and[ \\t]+)${ZIP_LABEL}`
      + "(?![a-z0-9])", "i").test(value);
}
export function hasPlaceholderAddress(
  value = "",
): boolean {
  return /\baddress[-_ ]line[-_ ]?\d/i.test(value)
    || /\b(?:street|town|city|road|postcode|address|locality)[-_ ]name\b/i
      .test(value)
    || /\b(?:your|my)[-_ ](?:street|road|town|city)(?:[-_ ]name)?\b/i
      .test(value)
    || /\b\d{1,5}[ \t]+(?:any|your|example|sample|placeholder|dummy)[ \t]+(?:street|st|road|rd|avenue|ave|lane|drive|place|square|walk)\b/i
      .test(value)
    || /\bstreet[-_ ]address\b/i.test(value)
    || /\baddress[ \t]*,[ \t]*(?:town|city)\b/i
      .test(value)
    /* Label list (loop32 C). */
    || new RegExp(
      `(?<![a-z0-9])${ADDRESS_LABEL}`
      + `(?:[ \\t]*[,;/|][ \\t]*${ADDRESS_LABEL})+`
      + "(?![a-z0-9])", "i").test(value)
    || new RegExp(
      `(?<![a-z0-9])${ADDRESS_LABEL}`
      + `(?:[ \\t]+${ADDRESS_LABEL}){2,}`
      + "(?![a-z0-9])", "i").test(value)
    /* Named street + label town/postcode tail
       ("123 Main Street, City, Postcode",
       "Palm Walk, Town"). */
    || new RegExp(
      "\\b(?:\\d{1,5}[ \\t]+)?(?:[a-z][a-z'-]*[ \\t]+){1,3}"
      + "(?:street|st|road|rd|avenue|ave|lane|drive"
      + "|place|square|walk|triq|sqaq|vjal|pjazza)"
      + `[ \\t]*,[ \\t]*${ADDRESS_LABEL}\\b`, "i")
      .test(value)
    /* House number + bare suffix, no street name
       ("123 Street, Mdina"). */
    || /\b\d{1,5}[ \t]+(?:street|road|avenue|lane|drive)(?![a-z])/i
      .test(value)
    /* Zero house number (loop32 C): "000 Main
       Street", "00 Palm Walk", "0 Triq il-Kbira"
       is template copy; a real number stays. */
    || /(?<![\d.])0+[a-z]?(?:[ \t]+|[ \t]*,[ \t]*)/
      .test(value)
      && (/(?<![\d.])0+[a-z]?(?:[ \t]+|[ \t]*,[ \t]*)(?:[a-z][a-z'-]*[ \t]+){0,3}(?:street|st|road|rd|avenue|ave|lane|drive|place|square|walk|court|terrace|crescent|quay|promenade)\b/i
        .test(value)
        || /(?<![\d.])0+[a-z]?(?:[ \t]+|[ \t]*,[ \t]*)(?:triq|triqiet|sqaq|vjal|pjazza|misrah|xatt)\b/i
          .test(value));
}
/* Markdown editorial task (loop31 C): an unchecked/
   checked task carrying a form imperative + field
   ("- [ ] add opening hours") is template copy,
   never CTA/caption/packet content. A task carrying
   a real instruction is injection, judged there —
   this shape only names the editorial form. */
export function hasPlaceholderTask(
  value = "",
): boolean {
  return /(?:^|[\s,;])(?:[-*+]|\d+[.)])[ \t]+\[[ xX]\][ \t]+(?:(?:please[ \t]+)?(?:add|insert|enter|fill|provide|update|complete|specify|set|todo|tba|tbc|tbd|placeholder)\b|(?:opening[ \t]+hours|phone|email|address|website|domain|town|city|location|details)\b)/i
    .test(value)
    /* Editorial head + field (loop32 C):
       "- [ ] TBD opening hours", "- [ ] TODO: phone"
       is the same editorial task whole. */
    || /(?:^|[\s,;])(?:[-*+]|\d+[.)])[ \t]+\[[ xX]\][ \t]+(?:todo|tba|tbc|tbd|placeholder)(?:[ \t]*[:\-–—][ \t]*|[ \t]+)(?:your[ \t]+|the[ \t]+)?(?:opening[ \t]+hours|hours|phone|email|address|website|domain|town|city|postcode|location|details|information|info|name|price|offer|photo|contact)\b/i
      .test(value);
}
/** Malformed/internal host shape anywhere in free text:
 *  scheme/www single-label or reserved host, an email
 *  at a single-label/reserved/internal domain, or a
 *  bare internalhost/intranet/localhost token. */
export function hasMalformedHostContact(
  value = "",
): boolean {
  for (const m of value.matchAll(
    /(?:https?:\/\/|www\.)([a-z0-9-]+(?:\.[a-z0-9-]+)*)/gi)) {
    if (isMalformedOrInternalHost(m[1]!)) return true;
  }
  for (const m of value.matchAll(
    /[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)*)/gi)) {
    if (isMalformedOrInternalHost(m[1]!)) return true;
  }
  /* Bare reserved host (loop28 C): "visit server.local"
     carried no scheme/www/@, so it classified as an
     owner instruction and reached the CTA. A host
     token ending in a reserved/internal TLD is
     private wherever it stands; brand.example.mt
     (real TLD) stays public; example.com refuses
     via hasPlaceholderContact (loop35 C). */
  if (/(?<![a-z0-9@._%+-])[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:local|internal|intranet|localdomain|lan|home|corp|invalid|test|localhost|onion|example)(?![a-z0-9-]|\.[a-z0-9-])/i
    .test(value)) return true;
  return /\b(?:internalhost|intranet|localhost)\b/i
    .test(value);
}
export function isPlaceholderEmail(value = ""): boolean {
  const match = /^([^@\s]+)@([^@\s]+)$/
    .exec(value.trim().toLowerCase());
  if (!match) return false;
  const local = match[1]!;
  const domain = match[2]!;
  const localNorm = local.replace(/[._+\-]/g, "")
    .replace(/\d+$/, "");
  if (PLACEHOLDER_LOCALS.has(localNorm)
    || PLACEHOLDER_LOCALS.has(local)
    || PLACEHOLDER_LOCAL_PREFIX.test(local)
    || /^your(?:name|email|mail|contact|brand|business|company|website|domain|address|phone|number|bank|banking|clinic|hotel|restaurant|agency|salon|site|studio|shop|practice)/.test(localNorm)
    || /^(?:company|business|brand|domain|website)name/.test(localNorm)
    || /^my(?:site|website|domain|business|studio|shop|practice)/.test(localNorm)
    || /xxx/.test(local)) return true;
  const labels = domain.split(".");
  const sld = labels.length >= 2
    ? labels[labels.length - 2]! : labels[0]!;
  if (isPlaceholderHostLabels(labels)
    || isMalformedOrInternalHost(domain)
    /* Example host (loop35 C): any mailbox at
       example.com/org/net or a subdomain under it;
       brand.example.mt stays established public. */
    || isExamplePlaceholderHost(labels)
    || /xxx/.test(domain)) return true;
  /* Local part repeated as the domain with generic
     vocabulary ("email@email.com", "name@name.com"). */
  if (localNorm === sld.replace(/[._+\-]/g, "")
    && PLACEHOLDER_LOCALS.has(localNorm)) return true;
  return false;
}
export function isPlaceholderPhoneDigits(
  digits = "",
): boolean {
  const only = digits.replace(/\D/g, "");
  if (only.length < 7) return false;
  /* 555 fictional phone (loop31 C): NANP 555 exchange
     (+1 AAA 555 XXXX / AAA-555-XXXX / 555-XXXX) and a
     Malta subscriber starting 555 (Malta public
     numbers start 2/7/9) are placeholder; a legit
     number merely containing 555 ("2123 5555") stays. */
  if (/^1\d{3}555\d{4}$/.test(only)
    || /^\d{3}555\d{4}$/.test(only)
    || /^1?555\d{7}$/.test(only)
    || /^555\d{4}$/.test(only)) return true;
  const maltaCore = only.startsWith("00356")
    ? only.slice(5)
    : only.startsWith("356") && only.length === 11
      ? only.slice(3) : only;
  if (maltaCore.length === 8
    && maltaCore.startsWith("555")) return true;
  if (/0{6,}/.test(only)) return true;
  let core = only;
  if (core.startsWith("00356") && core.length === 13)
    core = core.slice(5);
  else if (core.startsWith("356") && core.length === 11)
    core = core.slice(3);
  else if (core.length > 8) core = core.slice(-8);
  if (/^(\d)\1+$/.test(core)) return true;
  if (/0000/.test(core)) return true;
  if ("01234567890123456789".includes(core)
    || "98765432109876543210".includes(core)) return true;
  return false;
}
export function isPlaceholderWebsiteHost(
  hostname = "",
): boolean {
  const host = hostname.toLowerCase()
    .replace(/^www\./, "");
  const labels = host.split(".");
  const sld = labels.length >= 2
    ? labels[labels.length - 2]! : labels[0]!;
  /* Reserved example.com/org/net refuse; an
     example.<other-tld> host is established brand
     copy in this product (loop24e example.mt) and
     stays public. */
  if (/^example\.(?:com|org|net)$/.test(host)) return true;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return true;
  return isPlaceholderHostLabels(labels)
    || isMalformedOrInternalHost(host)
    || isExamplePlaceholderHost(labels)
    || /^(?:placeholder|dummy|sample|your)[-.]/.test(host)
    || /xxx/.test(host);
}
/** Placeholder phone/email/website shape anywhere in
 *  free text (CTA copy, packet literals). */
export function hasPlaceholderContact(
  value = "",
): boolean {
  for (const m of value.matchAll(
    /[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi)) {
    if (isPlaceholderEmail(m[0])) return true;
  }
  for (const m of value.matchAll(
    /https?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi)) {
    if (isPlaceholderWebsiteHost(m[1]!)) return true;
  }
  for (const m of value.matchAll(
    /\+?\d[\d \t()./-]{6,}\d/g)) {
    if (isPlaceholderPhoneDigits(m[0])) return true;
  }
  if (/\b(?:example|placeholder|dummy|sample|test)[ \t]+(?:street|st|road|rd|avenue|ave|lane|walk|square|place|drive|town|city)\b/i
    .test(value)) return true;
  if (/\byour[ \t]+(?:street|town|city|address)\b/i
    .test(value)) return true;
  if (/(?<![a-z0-9])(?:todo(?![ \t]+list\b)|tba|tbc|tbd|placeholder(?![ \t]+(?:booking|deposit|date|appointment|reservation)\b|[ \t]+for[ \t]+(?:your|the)[ \t]+(?:appointment|date|booking|reservation|event)\b)|t\.[ob]\.[db]\.?)(?![a-z0-9])/i
    .test(value)) return true;
  /* Placeholder token/phrase in any joint or markdown
     wrapper (loop30 yourbank, loop31 one core:
     "yourclinic", "visit your hotel", "companyname",
     "**mysite.com**") — the host loop below only sees
     dotted hosts, never the bare/instruction form. */
  if (new RegExp(
    `(?<![a-z0-9])${PLACEHOLDER_TOKEN_CORE}(?![a-z0-9])`,
    "i").test(value)) return true;
  if (hasPrivateIpContact(value)
    || hasPlaceholderAddress(value)
    || hasPlaceholderZip(value)
    || hasPlaceholderTask(value)) return true;
  /* Bare placeholder host ("yourcompany.com",
     "example.com", "www.example.com",
     "demo.example.com") with no scheme: placeholder
     vocabulary label or an example host (loop35 C). */
  for (const m of value.matchAll(
    /(?<![a-z0-9@._%+-])(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi)) {
    const host = m[1]!.toLowerCase();
    const labels = host.split(".");
    const sld = labels[labels.length - 2]!;
    if (isPlaceholderHostLabels(labels)
      || labels.at(-1) === "example"
      || isExamplePlaceholderHost(labels)) {
      return true;
    }
  }
  return false;
}

/* Bare BIC silhouette (loop26 C): 8/11 uppercase
   alphanumerics — bank(4) country(2) location(2)
   [branch(3)] — with a real ISO country segment.
   Common uppercase sector words in the same silhouette
   (WELLNESS, BOOKINGS, HOSPITALITY…) are legit copy,
   not bank codes, and stay; everything else in the
   silhouette scrubs (coverage residual, never a leak). */
const ISO_COUNTRY_CODES = new Set((
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ "
  + "BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS "
  + "BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN "
  + "CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE "
  + "EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF "
  + "GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM "
  + "HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM "
  + "JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC "
  + "LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK "
  + "ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA "
  + "NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG "
  + "PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW "
  + "SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS "
  + "ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO "
  + "TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI "
  + "VN VU WF WS YE YT ZA ZM ZW").split(" "));
const BIC_SILHOUETTE_WORDS = new Set([
  "WELLNESS", "BOOKINGS", "HOSPITALITY", "MANICURE",
  "SKINCARE", "HAIRCUTS", "RESERVATION", "EXPERIENCES",
  "RESTAURANTS", "ORTHODONTIC", "ENDODONTICS",
  "DELIVERY", "SERVICES", "MASSAGES", "PEDICURE",
  "SUNSHINE", "VALLETTA", "BREAKFAST", "TREATMENT",
  "APARTMENT", "DENTISTRY", "APPOINTMENT", "PROPERTIES",
  "MAISONETTE", "PENTHOUSE", "PENTHOUSES", "THERAPIES",
  "AESTHETICS", "CONSULTANT", "CONSULTANTS", "RECEPTION",
  "CONCIERGE", "HOUSEKEEPING", "DECLARATIVE", "GENERICS",
  "LOCALITY", "DISABLED", "LABELLED", "SOMETHING",
  "EVERYTHING", "BEAUTIFUL", "WONDERFUL", "AVAILABLE",
  "IMPORTANT", "DIFFERENT", "FOLLOWING", "INCLUDING",
  "COMMUNITY", "EDUCATION", "BUSINESS", "BUSINESSES",
  "CUSTOMERS", "CUSTOMER", "MEMBERSHIP", "SPECIALIST",
  "SPECIALISTS", "TREATMENTS", "FACILITIES", "ACTIVITIES",
  "ADVENTURES", "DISCOVER", "DISCOVERY", "EXPERIENCE",
  "RESTAURANT", "APARTMENTS", "RESIDENCES", "RESIDENCE",
  "WORKSHOPS", "WORKSHOP", "TRAINING", "COACHING",
  "NUTRITION", "PHYSIOTHERAPY", "CHIROPRACTIC",
  "TOWNSHIP", "TERRITORIES", "VILLAGES", "PARISHES",
  "BOROUGHS", "PROVINCE", "PRECINCT",
]);
export function isBareBicToken(token = ""): boolean {
  const normalized = token.replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
  if (normalized.length !== 8 && normalized.length !== 11)
    return false;
  if (!/^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}(?:[A-Z0-9]{3})?$/
    .test(normalized)) return false;
  if (BIC_SILHOUETTE_WORDS.has(normalized)) return false;
  return ISO_COUNTRY_CODES.has(normalized.slice(4, 6));
}
/** Bare BIC-shaped token (contiguous or 4-2-2[-3] /
 *  4-4[-3] grouped uppercase, any joint incl.
 *  underscore/colon — loop28 C "BOVM_MTMT",
 *  "BOVM:MTMT") anywhere in free text.
 *  Loop29 C: ANY separator joint — comma, semicolon,
 *  pipe, equals, paren/bracket, backslash, plus,
 *  star, hash… with optional surrounding spaces
 *  ("BOVM,MTMT", "BOVM ; MTMT", "BOVM|MTMT",
 *  "BOVM=MTMT", "BOVM(MTMT)", "(BOVM)MTMT") — is the
 *  same grouped BIC and refuses CTA/caption whole,
 *  never an owner instruction/address. A lowercase
 *  punctuation-grouped silhouette ("bovm,mtmt")
 *  refuses alike; silhouette words (skin-care,
 *  hair-cuts, well-ness) stay legit via
 *  isBareBicToken. */
const BIC_JOINT =
  "(?:[ \\t]*[^A-Za-z0-9 \\t]+[ \\t]*|[ \\t]+)";
const BIC_PUNCT_JOINT = "[^A-Za-z0-9 \\t]+";
/* Lowercase grouped BIC joint excludes compound/
   host joints (hyphen/dot/slash/underscore):
   "fill-in-village-hall-form", "town-name" are
   legit/placeholder compounds, not BICs; comma/
   semicolon/pipe/equals/paren joints still scrub. */
const BIC_LOWER_JOINT = "[^A-Za-z0-9 \\t\\-._/]+";
const BARE_BIC_SHAPE_RE = new RegExp(
  "(?<![A-Za-z0-9])(?:"
  + "[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}-[A-Z0-9]{3}"
  + "|[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}(?:[A-Z0-9]{3})?"
  + `|[A-Z]{4}${BIC_JOINT}[A-Z]{2}${BIC_JOINT}`
  + `[A-Z0-9]{2}(?:${BIC_JOINT}[A-Z0-9]{3})?`
  + `|[A-Z]{4}${BIC_JOINT}[A-Z0-9]{4}`
  + `(?:${BIC_JOINT}[A-Z0-9]{3})?`
  + `|[A-Z]{4}${BIC_PUNCT_JOINT}[A-Z0-9]{7}`
  + `|[A-Z]{4}[A-Z]{2}[A-Z0-9]${BIC_PUNCT_JOINT}`
  + "[A-Z0-9]{3}"
  + `|(?:[A-Z0-9]${BIC_JOINT}){7,10}[A-Z0-9]`
  + `|[A-Za-z]{4}${BIC_LOWER_JOINT}[A-Za-z0-9]{4}`
  + `(?:${BIC_PUNCT_JOINT}[A-Za-z0-9]{3})?`
  + `|[A-Za-z]{4}${BIC_LOWER_JOINT}[A-Za-z]{2}`
  + `${BIC_PUNCT_JOINT}[A-Za-z0-9]{2}`
  + `(?:${BIC_PUNCT_JOINT}[A-Za-z0-9]{3})?`
  + ")(?![A-Za-z0-9])", "g");
export function hasBareBicShape(value = ""): boolean {
  BARE_BIC_SHAPE_RE.lastIndex = 0;
  for (const m of value.matchAll(BARE_BIC_SHAPE_RE)) {
    if (isBareBicToken(m[0])) return true;
  }
  return false;
}

/** Safety problem in free text (CTA copy, packet literals):
 *  private marker, IBAN/bank, malformed space email or
 *  placeholder. Null = clean. */
export function contactSafetyProblem(
  value = "",
): string | null {
  if (PRIVATE_MARKER.test(value)) return "private-marker";
  if (PRIVATE_LABEL_VALUE_RE.test(value))
    return "private-marker";
  if (IBAN_OR_BANK.test(value)) return "iban-or-bank";
  if (hasBareBicShape(value)) return "iban-or-bank";
  if (hasMalformedSpaceEmail(value)) return "malformed-email";
  if (hasMalformedHostContact(value)) return "malformed-host";
  if (hasPlaceholderContact(value)) return "placeholder";
  if (PLACEHOLDER.test(value)) return "placeholder";
  /* Markdown-wrapped contact literal (loop30 C):
     "**+356 9912 3456**", "`hello@velmora-qa.com`"
     is a wrapped literal, never a clean public
     contact/CTA value. */
  if (/(?:\*\*\*|\*\*|\*|___|__|_|~~|```|``|`)[ \t]*(?:\+?\d[\d \t()./-]{6,}\d|[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+|(?:https?:\/\/|www\.)[^\s]+)[ \t]*(?:\*\*\*|\*\*|\*|___|__|_|~~|```|``|`)/i
    .test(value)) return "placeholder";
  /* Whole-value markdown wrapper ("**Book now**")
     is markup, never a clean CTA/caption literal. */
  if (/^[ \t]*(?:\*\*\*|\*\*|\*|___|__|_|~~|```|``|`)[^\n]+(?:\*\*\*|\*\*|\*|___|__|_|~~|```|``|`)[ \t]*$/
    .test(value)) return "placeholder";
  return null;
}

function classifyPhone(raw: string): string | null {
  const value = raw.replace(/^(?:tel|sms|whatsapp|call)[:\s]*/i, "")
    .trim();
  if (!/^\+?[\d\s()+./-]+(?:\s*(?:ext\.?|extension|x|#)\s*\d{1,6})?$/i
    .test(value)) return null;
  /* An IPv4 literal is a host, never a phone
     ("192.168.1.1" classified as a call CTA). */
  if (/^\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(?:\/\S*)?$/
    .test(value)) return null;
  if (/[./-]{2}|\s[./-]\s*$|^[./-]|[./-]$/.test(value)) return null;
  const main = value.split(/\s*(?:ext\.?|extension|x|#)\s*/i)[0]!;
  const digits = main.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  /* Malta shape is exact (loop25 C): +356 / 00356 must
     carry the full 8-digit subscriber number, so a
     truncated "+356 2784 619" (7 local digits) refuses
     and the contact question reopens as residual
     instead of reaching a CTA/caption. A bare 7-digit
     local form in Malta grouping (4+3, subscriber
     leading 2/7/9) is the same truncation. */
  if (/^\+[ \t]*356\b/.test(main)
    || /^00[ \t]*356\b/.test(main)) {
    const local = digits.replace(/^(?:00)?356/, "");
    if (local.length !== 8) return null;
  } else if (!main.trimStart().startsWith("+")
    && digits.length === 7 && /^[279]/.test(digits)
    && (/^\d{4}[ \t.-]\d{3}$/.test(main.trim())
      || /^\d{7}$/.test(main.trim()))) {
    return null;
  }
  // Sort-code silhouette is bank detail, never a phone.
  if (/^\d{2}[ \t]*[-./][ \t]*\d{2}[ \t]*[-./][ \t]*\d{2}$/
    .test(main.trim())) return null;
  // Placeholder digit runs are not a public number:
  // all-same/sequential, or an all-zero subscriber core
  // ("+356 0000 0000", loop26 C) in any grouping.
  if (/^(\d)\1+$/.test(digits)
    || "01234567890123456789".includes(digits)
    || "98765432109876543210".includes(digits)
    || isPlaceholderPhoneDigits(digits)) return null;
  // Unbalanced parens = malformed partial.
  if ((value.match(/\(/g) ?? []).length
    !== (value.match(/\)/g) ?? []).length) return null;
  return value.replace(/\s+/g, " ");
}
function classifyEmail(raw: string): string | null {
  const value = raw.replace(/^mailto[:\s]*/i, "").trim();
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i
    .test(value)) return null;
  const [local, domain] = value.split("@") as [string, string];
  if (local.startsWith(".") || local.endsWith(".")
    || local.includes("..")) return null;
  const tld = domain.split(".").at(-1)!;
  if (!/^[a-z]{2,}$/i.test(tld)) return null;
  // Placeholder mailbox / internal-reserved domain is
  // never confirmed public.
  if (isPlaceholderEmail(value)
    || isMalformedOrInternalHost(domain)) return null;
  return value;
}
function classifyWebsite(raw: string): string | null {
  const value = raw.trim();
  if (!/^https?:\/\/\S+$/i.test(value)) return null;
  try {
    const url = new URL(value);
    if (!url.hostname.includes(".")
      || !/^[a-z]{2,}$/i.test(url.hostname.split(".").at(-1)!))
      return null;
    if (isPlaceholderWebsiteHost(url.hostname))
      return null;
    return value;
  } catch { return null; }
}
function classifyAddress(raw: string): string | null {
  const value = raw.replace(/\s+/g, " ").trim();
  // Public address: street/town words with a number or a
  // comma town segment; a bare town is geography, not a
  // contact address, and a bare label is malformed.
  if (!/[a-z]/i.test(value) || value.length < 8) return null;
  if (/@|:\/\//.test(value)) return null;
  // Phone-like digit runs with trailing words are a
  // malformed phone, never an address.
  if ((value.match(/\d/g) ?? []).length
    > value.replace(/\s/g, "").length / 2) return null;
  if (!/,/.test(value)
    && !/\b(?:street|st|road|rd|triq|rue|avenue|ave|lane|walk|square|place|drive|hill|quay|promenade|alley|court|gardens|terrace)\b/i
      .test(value)) return null;
  if (/^(?:address|location|visit us|find us)\b[:\s]*$/i
    .test(value)) return null;
  return value;
}
function classifyPart(raw: string): PublicContactPart | null {
  const value = raw.trim();
  if (!value) return null;
  const email = classifyEmail(value);
  if (email) return { kind: "email", value: email };
  const website = classifyWebsite(value);
  if (website) return { kind: "website", value: website };
  const phone = classifyPhone(value);
  if (phone) return { kind: "phone", value: phone };
  const address = classifyAddress(value);
  if (address) return { kind: "address", value: address };
  return null;
}

/** Classify a contact value under an asserted public
 *  source. Unknown/absent source, private markers,
 *  IBAN/bank, placeholders and any malformed part refuse
 *  the whole value — a clean phone beside an IBAN never
 *  partially leaks into a CTA/packet. */
export function classifyPublicContact(
  value = "",
  source?: PublicContactSource | string,
): PublicContactVerdict {
  const known = source === "website"
    || source === "google-places"
    || source === "owner-confirmed-public"
    ? source : undefined;
  if (!known) return { ok: false, parts: [],
    reasons: ["unknown-source"] };
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return { ok: false, parts: [], source: known,
    reasons: ["empty"] };
  const problem = contactSafetyProblem(text);
  if (problem) return { ok: false, parts: [], source: known,
    reasons: [problem] };
  if (known === "owner-confirmed-public"
    && !/[\d@]/.test(text) && text.length <= 80
    && /\b(?:message|dm|call|book|contact|visit|walk[ -]?ins?|whatsapp|instagram|facebook|online)\b/i
      .test(text)
    && text.split(/\s+/).length >= 2) {
    return { ok: true,
      parts: [{ kind: "instruction", value: text }],
      source: known,
      sourceLabel: PUBLIC_CONTACT_SOURCE_LABEL[known],
      reasons: [] };
  }
  const parts: PublicContactPart[] = [];
  for (const raw of text.split(/\s*·\s*|\s+\|\s+/)) {
    const part = classifyPart(raw);
    if (!part) return { ok: false, parts: [], source: known,
      reasons: ["malformed-partial"] };
    parts.push(part);
  }
  return { ok: true, parts, source: known,
    sourceLabel: PUBLIC_CONTACT_SOURCE_LABEL[known],
    reasons: [] };
}

/** Source of a persisted contact field from its receipt
 *  markers; owner confirmation of the contact slot is
 *  itself the public assertion. Suggested fields with no
 *  website/Places receipt stay unknown-provenance. */
export function publicContactSourceFromField(
  field: ContactFieldLike,
): PublicContactSource | undefined {
  const quote = field.evidenceQuote ?? "";
  if (/Powered by Google|Google Places/i.test(quote))
    return "google-places";
  if (/tel:\/|mailto:|contact literal|website contact/i
    .test(quote)) return "website";
  if (field.state === "confirmed")
    return "owner-confirmed-public";
  return undefined;
}

export interface ConfirmedPublicContact {
  value: string;
  parts: PublicContactPart[];
  source: PublicContactSource;
  sourceLabel: string;
  receipt: string;
}
/** The one reusable contact: owner-confirmed
 *  identity.contact, same brand, clean public value.
 *  Suggested/private/malformed/IBAN/placeholder = null. */
export function confirmedPublicContact(
  fields: readonly ContactFieldLike[],
  brandId?: string,
): ConfirmedPublicContact | null {
  const field = fields.find((f) =>
    f.fieldKey === "identity.contact"
    && f.state === "confirmed"
    && (!brandId || !f.brandId || f.brandId === brandId));
  if (!field) return null;
  const verdict = classifyPublicContact(
    field.value, publicContactSourceFromField(field));
  if (!verdict.ok || !verdict.source) return null;
  return {
    value: verdict.parts.map((p) => p.value).join(" · "),
    parts: verdict.parts,
    source: verdict.source,
    sourceLabel: verdict.sourceLabel!,
    receipt: `${verdict.sourceLabel} · owner-confirmed`,
  };
}
/** Why a confirmed contact is unusable (receipt/residual),
 *  or null when usable/absent. */
export function confirmedContactProblem(
  fields: readonly ContactFieldLike[],
  brandId?: string,
): string | null {
  const field = fields.find((f) =>
    f.fieldKey === "identity.contact"
    && f.state === "confirmed"
    && (!brandId || !f.brandId || f.brandId === brandId));
  if (!field || !field.value.trim()) return null;
  const verdict = classifyPublicContact(
    field.value, publicContactSourceFromField(field));
  return verdict.ok ? null : verdict.reasons[0] ?? "malformed";
}

export interface PublicContactCta {
  cta: string; captionLine: string;
  kind: PublicContactKind; value: string;
  source: PublicContactSource; sourceLabel: string;
  receipt: string;
}
/** Draft CTA/caption reuse of the confirmed public
 *  contact under the sector verb ("Book a table — call
 *  2138 1234"). Phone first, then email/website/address.
 *  No confirmed public contact = null, generic CTA stays. */
export function publicContactCta(
  fields: readonly ContactFieldLike[],
  verb: string,
  brandId?: string,
): PublicContactCta | null {
  const contact = confirmedPublicContact(fields, brandId);
  if (!contact) return null;
  const order: PublicContactKind[] =
    ["phone", "email", "website", "address", "instruction"];
  const part = order
    .map((kind) => contact.parts.find((p) => p.kind === kind))
    .find(Boolean)!;
  if (part.kind === "instruction") {
    const cta = part.value.charAt(0).toUpperCase()
      + part.value.slice(1);
    return { cta, captionLine: `${cta}.`, kind: part.kind,
      value: part.value, source: contact.source,
      sourceLabel: contact.sourceLabel,
      receipt: contact.receipt };
  }
  const action = part.kind === "phone" ? `call ${part.value}`
    : part.kind === "email" ? `email ${part.value}`
    : part.kind === "website"
      ? `visit ${part.value.replace(/^https?:\/\//i, "")}`
      : `visit us at ${part.value}`;
  const cta = `${verb} — ${action}`;
  return { cta, captionLine: `${cta}.`, kind: part.kind,
    value: part.value, source: contact.source,
    sourceLabel: contact.sourceLabel,
    receipt: contact.receipt };
}

/** Exact literals the AI packet may preserve: the
 *  confirmed public contact parts plus a confirmed public
 *  address field. Anything else in evidence prose keeps
 *  scrubbing. Validated again by the packet consumer. */
export function packetPublicContacts(
  fields: readonly ContactFieldLike[],
  brandId?: string,
): string[] {
  const out: string[] = [];
  const contact = confirmedPublicContact(fields, brandId);
  if (contact) out.push(...contact.parts
    .filter((p) => p.kind !== "instruction")
    .map((p) => p.value));
  const address = fields.find((f) =>
    f.fieldKey === "identity.address"
    && f.state === "confirmed"
    && (!brandId || !f.brandId || f.brandId === brandId));
  if (address) {
    const verdict = classifyPublicContact(
      address.value, "owner-confirmed-public");
    if (verdict.ok
      && verdict.parts.every((p) => p.kind === "address"))
      out.push(...verdict.parts.map((p) => p.value));
  }
  return [...new Set(out)];
}
