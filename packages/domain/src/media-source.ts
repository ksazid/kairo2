/** Structured media provenance (Sazid loop29, MAKE EASY;
 *  loop34 Slice B source/provider symmetry;
 *  loop35 Slice B upload/brand media-tail compounds;
 *  loop36 Slice B descriptive upload/generate
 *  compounds -- clinic-uploaded-photo, uploaded-
 *  treatment-room, owner-uploaded-interior and
 *  uploaded-by-owner-<descriptive> are owner exactly
 *  as ai-generated-interior, generated-treatment-
 *  image, ai-created-photo and generated-by-ai-
 *  <descriptive> are ai; a customer/client/staff/
 *  third-party upload stays stock and a stock +
 *  bare-generated compound is ambiguous-safe stock;
 *  loop37 Slice B descriptive UNKNOWN scene --
 *  uploaded-<unknownscene>-photo, owner-uploaded-
 *  <unknownscene> and uploaded-by-owner-
 *  <unknownscene> are owner exactly as generated-
 *  <unknownscene>-image, ai-generated-<unknownscene>,
 *  generated-by-ai-<unknownscene> and provider-
 *  <unknownscene> are ai, glued/camel/spaced, while
 *  an unknown-actor upload (uploaded-by-visitor/
 *  guest/customer/client/staff/photographer/
 *  influencer/partner, visitor-uploaded-photo)
 *  stays stock, never owner, and an explicit ai/
 *  provider generate with a guard-actor tail stays
 *  ai; loop38 Slice B third-party actor + replace
 *  -- a third-party/other actor upload/replace/
 *  provided/supplied/photo compound (third-party,
 *  external party, partner, vendor, supplier,
 *  agency, photographer, guest, customer, client,
 *  staff, influencer, creator, contributor,
 *  freelancer, contractor, platform, portal, glued/
 *  camel/spaced/label) is stock, never owner/brand,
 *  even beside upload/replace/owner words, and a
 *  bare third-party generate is never ai, while an
 *  explicit ai/provider generate keeps ai; an
 *  explicit owner replace compound (owner-replaced-
 *  photo, replaced-by-owner, owner replacement
 *  image, replace-with-owner-photo) is owner, a
 *  structured brand replace is brand, an ai/
 *  provider replace is ai, an unknown replace is
 *  stock; loop39 Slice B unknown-actor position
 *  grammar -- an unknown named/role actor in actor
 *  position (replaced/uploaded-by-<unknown>,
 *  <unknown>-replaced/uploaded/replacement, swap
 *  by/with <unknown>, owner/brand/ai-replaced-by-
 *  <unknown>, <unknown>-brand-asset, role actors
 *  concierge/stylist/editor/family/master/... in
 *  actor position, glued/camel/spaced/label) is
 *  stock, never owner/brand/ai, even beside an
 *  explicit owner/brand/ai word, while a pure
 *  explicit owner/brand/ai replace/upload, a
 *  descriptive scene prefix/tail and an explicit
 *  ai/provider generate with a guard tail keep
 *  their class):
 *  caption text NEVER decides provenance. Sentence
 *  captions, actor names, virtual/CGI words in a
 *  caption -- all ignored for classification.
 *  Media source is ONLY structured, and the structured
 *  fields are symmetric: an explicit generate/provider
 *  AI claim in source OR provider (or a JSON ref's
 *  mediaSource/sourceType/providerName/generatedBy/
 *  origin, string or {name,type,...} object) is ai in
 *  domain, UI, API, JSON and SQL alike; an explicit
 *  upload claim in either field is owner, media
 *  tail included (photo_uploaded, uploaded-image,
 *  owner-upload-photo, upload_by_owner; brand-
 *  uploaded-photo / brand-asset-photo = brand),
 *  exactly as a generate compound is ai; a
 *  customer/client/staff (third-party) upload is
 *  NOT an owner claim and stays stock:
 *   - explicit upload ref (uploaded) = owner
 *     (brand-asset ref = brand, also "Your photo");
 *   - explicit generate (ai/generated/genai token
 *     compound or a named generation provider, with
 *     version/tier/media tails) = ai;
 *   - everything else with media = labelled stock
 *     (attribution exactly "Licensed stock");
 *   - zero refs / no media = none.
 *  JSON caption keys (developerRender, virtualConcierge,
 *  supplier, ...) are caption text: stock unless a
 *  structured upload/generate ref says otherwise.
 *  OLD PATH DISABLED: caption/attribution/JSON-key
 *  provenance classification (actor/host/CGI sentence
 *  and label shapes) removed from the decision path. */
export type MediaSource = "owner" | "brand" | "stock" | "ai" | "none";

export interface MediaSourceInfo {
  mediaSource?: MediaSource;
  mediaAttribution?: string;
}

/** A structured provenance value: a token string, or a
 *  JSON object naming it ({name}/{type}/{provider}/
 *  {source}/{mediaSource}) as imported refs carry. */
export type MediaProvenanceValue = string | {
  name?: string; type?: string; provider?: string;
  source?: string; mediaSource?: string;
};

/** A persisted media record / library ref, as stored server-side. */
export interface MediaRecordLike {
  id?: string;
  libraryAssetId?: string;
  name?: string;
  kind?: string;
  source?: MediaProvenanceValue;
  provider?: MediaProvenanceValue;
  /* Alternate structured JSON keys (loop34 B): the same
     explicit claim under any of these keys decides
     exactly as source/provider, in domain and SQL. */
  mediaSource?: MediaProvenanceValue;
  sourceType?: MediaProvenanceValue;
  providerName?: MediaProvenanceValue;
  generatedBy?: MediaProvenanceValue;
  origin?: MediaProvenanceValue;
}

export function isMediaSource(value: unknown): value is MediaSource {
  return value === "owner" || value === "brand" || value === "stock"
    || value === "ai" || value === "none";
}

/* GenAI canonicalisation (QA 4e9ec08 Slice B): source
   "GenAI" classified as none, so GenAI+owner resolved owner
   and a GenAI label fell through to stock. Source values are
   compared separator/case-insensitively (GenAI / gen-ai /
   gen_ai / Gen AI / generative-ai all canonicalise alike)
   everywhere a source is read: persisted record, provider,
   claimed __mediaSource, caption label, attribution.
   OLD PATH DISABLED: exact hyphenated set without "genai". */
/* SINGLE SOURCE (QA 4b9b08a Slice B): these canonical token
   lists + label variants below are the one GenAI provider
   list shared by domain, UI (via domain resolver), API and
   SQL. scripts/genai-media-source-sql.mjs parses the marked
   arrays and GENERATES migration 0074 from them; the loop11
   tests enforce token-for-token parity, so a provider added
   here without regenerating SQL (or vice versa) fails. */
export const AI_SOURCE_CANONICAL_TOKENS = [
  "ai", "aigenerated", "generatedbyai", "aiimage", "aiphoto",
  "artificialintelligence", "genai", "generativeai", "aigen",
  "genaiimage", "genaiphoto", "generated",
  // QA ee2c703 B: synthetic / machine-generated provenance.
  "synthetic", "syntheticimage", "syntheticphoto", "syntheticmedia",
  "machinegenerated", "machinegeneratedimage", "computergenerated",
  "computergeneratedimage", "cgimage",
  /* QA 9f40ddd B: digitally-generated / generated-shape
     provenance classified none/stock/owner. */
  "digitallygenerated", "digitallygeneratedimage",
  "digitallycreated", "generateddigitally", "digitalgenerated",
  "algorithmicallygenerated", "neuralgenerated",
  "syntheticallygenerated", "machinecreated", "computermade",
  /* QA 75a6f1d B parity: digitally rendered domain ai,
     SQL none. Rendered/created/made/designed heads in
     either order canonicalise alike everywhere. */
  "digitallyrendered", "rendereddigitally", "createddigitally",
  "digitallymade", "digitallydesigned", "digitallyillustrated",
  "computercreated", "computerrendered", "machinerendered",
  "algorithmicallycreated", "algorithmicallyrendered",
  "syntheticallycreated", "syntheticallyrendered",
  "syntheticallymade", "neurallygenerated",
  /* QA 9270369 B glued caption: AIcrafted / AIcreated /
     AImade / AIrendered bare labels classified none. The
     ai/genai + generation-verb compound is one canonical
     shape, whatever verb follows. */
  "aicrafted", "aicreated", "aimade", "airendered",
  "aidesigned", "aiproduced", "aiillustrated",
  "genaicrafted", "genaicreated", "genaimade",
  "genairendered", "aivideo", "aiavatar", "genaivideo",
  /* QA 03b9af0 B glued/versioned: AIpainted classified
     none on caption/attribution surfaces. The ai/genai
     + generation-verb compound is one shape whatever
     verb follows -- painted/drawn/edited/enhanced/
     upscaled/restored/colourised included, and the
     verb-by-ai order (paintedbyai) alike. */
  "aipainted", "aidrawn", "aiedited", "aienhanced",
  "aiupscaled", "airestored", "aicolourised",
  "aicolorized", "aicoloured", "aicolored",
  "genaipainted", "genaidrawn", "genaiedited",
  "createdbyai", "madebyai", "paintedbyai", "drawnbyai",
  "renderedbyai", "designedbyai", "craftedbyai",
  "producedbyai", "illustratedbyai", "editedbyai",
  /* QA 5a107cc B disclosure class: Neural / Gen-AI /
     A.I. / Artificial intelligence / AI social /
     Machine made leaked owner/stock on caption and
     attribution surfaces. Disclosure heads are one
     canonical class, separator/case-insensitively. */
  "neural", "neuralimage", "neuralphoto", "neuralmade",
  "neuralcreated", "neuralrendered", "machinemade",
  "aisocial", "aisocialimage", "aisocialmedia",
  "artificialintelligenceimage",
  "artificialintelligencephoto", "genaiart",
  /* QA 7178401 B text-to-image disclosure leaked owner
     on caption/attribution: prompt/text/image-to-media
     generation shapes are AI disclosure, bare or with
     a tail, exactly as neural/genai heads. */
  "texttoimage", "texttovideo", "prompttoimage",
  "prompttovideo", "imagetoimage", "imagetovideo",
  "text2image", "text2video",
  /* QA 76d812c B GenAI tail: txt2img/img2img/prompt/
     diffusion/synthetic-photograph disclosure leaked
     owner on caption/attribution/acquisition tails. */
  "txt2img", "img2img", "txt2image", "img2image",
  /* QA 61f4f08 B prompt-based parity: source field
     resolved none while caption/attribution ai. */
  "promptbased", "promptbasedimage", "promptbasedphoto",
  "promptdriven", "promptdrivenimage",
  "texttoimg", "promptgenerated", "diffusionmodel",
  "diffusionimage", "syntheticphotograph",
  "syntheticphotographs",
  /* Loop23 B disclosure fresh: model-generated /
     rendered-visual / prompt-visual / unknown-provider
     glued shapes labelled owner. */
  "modelgenerated", "modelrendered", "modelcreated",
  "promptvisual", "promptimage", "renderedvisual",
  "generatedvisual", "unknownprovider", "aivisual",
  "genaivisual", "syntheticvisual", "neuralvisual",
  /* Loop27 B: virtual/digital presenter/spokesperson,
     foundation model, generative fill disclosure. */
  "virtualpresenter", "digitalpresenter",
  "virtualspokesperson", "digitalspokesperson",
  "syntheticpresenter", "softwarepresenter",
  "foundationmodel", "generativefill",
  "generativeexpand", "generativemodel",
  /* Loop28 B: virtual/digital host/stylist,
     digitally simulated, CGI render disclosure. */
  "virtualhost", "digitalhost", "virtualstylist",
  "digitalstylist", "digitallysimulated",
  "simulatedimage", "cgirender", "cgirendered",
] as const;
const AI_SOURCE_CANONICAL = new Set<string>(AI_SOURCE_CANONICAL_TOKENS);
/* AI generation providers (QA de6323e B): provider/source
   "OpenAI / Midjourney / DALL-E / Firefly" classified none,
   so provider media fell through to owner/stock/none. A
   generation provider in the structural source/provider
   field IS ai provenance, whoever uploaded the file.
   OLD PATH DISABLED: genai/ai spellings only, providers
   unrecognised. */
export const GENAI_PROVIDER_CANONICAL_TOKENS = [
  "openai", "chatgpt", "dalle", "dalle2", "dalle3", "midjourney",
  "firefly", "adobefirefly", "stablediffusion", "stabilityai",
  "ideogram", "flux", "blackforestlabs", "imagen", "googleimagen",
  "leonardo", "leonardoai", "runway", "runwayml", "pika", "sora",
  "veo", "kling", "hailuo", "recraft", "krea", "magnific",
  "magicmedia", "bingimagecreator", "microsoftdesigner", "replicate",
  "fal", "falai", "geminiimage", "nanobanana",
  /* QA ee2c703 B model/provider class: GPT-4o / gpt-image-1 /
     Gemini / SDXL / Copilot / Grok classified none. A model
     name in the structural source/provider field IS ai
     provenance, separator/case-insensitively. */
  "gpt4o", "gpt4", "gpt5", "gptimage", "gptimage1", "chatgptimage",
  "gemini", "googlegemini", "geminiimage", "sdxl",
  "stablediffusionxl", "copilot", "microsoftcopilot", "bingcopilot",
  "grok", "xai", "synthetic", "machinegenerated",
  /* QA 9f40ddd B model/provider class: Claude / Llama /
     Mistral / DeepSeek / Qwen / SD3.5 / digitally-generated
     classified none, and provider->owner over an uploaded
     source claim. Any model/provider token in the structural
     source/provider field IS ai provenance, separator/case-
     insensitively, and beats owner/stock. Bare corporate
     names with a legit owner meaning (google, microsoft,
     adobe, alibaba, meta, amazon, apple) are NOT here --
     only their model compounds are. */
  "claude", "anthropic", "anthropicclaude", "claudesonnet",
  "claudehaiku", "claudeopus", "claude35sonnet", "claude3sonnet",
  "llama", "metallama", "llama3", "llama2", "llama4", "metaai",
  "mistral", "mistralai", "mixtral", "deepseek", "qwen",
  "alibabaqwen", "qwenvl", "sd35", "sd3", "stablediffusion35",
  "stablediffusion3", "digitallygenerated", "computergenerated",
  "gemma", "googlegemma", "phi", "microsoftphi", "falcon",
  "hunyuan", "seedream", "bytedanceseedream", "cogview",
  "kolors", "luma", "lumalabs", "dreammachine", "minimax",
  "haiper", "genmo", "fluxpro", "blackforest", "imagen4",
  "imagen3", "veo3", "sora2", "runwaygen", "nanobanana",
  "amazonnova", "bedrock", "appleintelligence", "galaxyai",
  "nemotron", "nvidiaai", "workersai", "cloudflareworkersai",
  "groq", "cohere", "huggingface", "perplexity",
  "canvamagic", "magicstudio", "picsartai", "lensa",
  /* QA 75a6f1d B providers 51/65: Higgsfield / Wan /
     Kandinsky / Meta Imagine / Seedance / PixVerse / Vidu /
     CogVideoX / Mochi / LTX / SkyReels / ERNIE / Aurora /
     SD3 Medium classified none. A generation provider or
     model token in the structural source/provider field
     IS ai provenance, separator/case-insensitively, and
     beats owner/stock. Bare "imagine"/"aurora"/"wan" are
     provider values only in this structural field (and
     verb/media-head caption shapes below), never a bare
     caption word alone. */
  "higgsfield", "higgsfieldai", "wan", "wan21", "wan22",
  "wanx", "kandinsky", "kandinsky3", "metaimagine", "imagine",
  "seedance", "seedance1", "bytedanceseedance", "pixverse",
  "pixverseai", "vidu", "viduai", "cogvideox", "cogvideo",
  "mochi", "mochi1", "ltx", "ltxvideo", "ltxv", "lightricks",
  "skyreels", "ernie", "erniebot", "ernievilg", "baiduernie",
  "aurora", "sd3medium", "stablediffusion3medium",
  "sd3large", "stablediffusion3large", "morph", "morphstudio",
  "viggle", "hedra", "klingai", "hailuoai", "pikaart",
  "runwaygen4", "runwaygen3", "gen4", "tongyi", "sberkandinsky",
  /* QA 4b9b08a B providers 56/68: NightCafe / Craiyon /
     Artbreeder / DeepAI / StarryAI / TensorArt / SeaArt /
     DreamStudio / Google Flow / Whisk / ImageFX / Meta
     Movie Gen leaked owner/stock/none. Same structural
     rule: a generation provider/model token in source,
     provider, caption label or attribution IS ai, beats
     owner/stock. Bare corporate names still excluded;
     only model compounds (googleflow, googlewhisk,
     metamoviegen) are listed. Whisk/flow compounds only
     in caption/name shapes (kitchen whisk, water flow
     are legit words); the bare tokens are provider-field
     values here. */
  "nightcafe", "nightcafestudio", "craiyon", "artbreeder",
  "deepai", "starryai", "tensorart", "tensorartai", "seaart",
  "seaartai", "dreamstudio", "googleflow", "flowai",
  "whisk", "googlewhisk", "imagefx", "metamoviegen",
  "moviegen", "playgroundai", "lexica",
  "bluewillow", "wombo", "wombodream", "getimg", "getimgai",
  "imagineart", "artguru", "deepdream", "deepdreamgenerator",
  "fotorai", "pixlrai", "canvaai", "recraftai", "kreaai",
  "ideogramai", "leonardophoenix", "phoenixai", "fluxai",
  "runwayaleph", "kling2", "veo2", "veo31",
  "imagen2", "dalle4", "gptimage15", "chatgpt4o",
  /* QA 72fe152 B providers: Dreamina / Jimeng / Adobe
     Express / Picsart / Fotor / Pixlr / Canva Dream Lab /
     Microsoft Image Creator / Synthesia / HeyGen / D-ID
     leaked structured+caption+all surfaces. Same rule:
     generation provider token in source/provider/caption
     label/attribution IS ai, beats owner/stock. Bare
     corporate/product-generic names (adobe, microsoft,
     canva, express) are NOT here -- only compounds.
     "did" is the D-ID canonical form: structured field
     only, excluded from bare caption labels below (verb). */
  "dreamina", "dreaminaai", "jimeng", "jimengai",
  "adobeexpress", "picsart", "fotor", "pixlr",
  "canvadreamlab", "dreamlab", "microsoftimagecreator",
  "synthesia", "synthesiaai", "heygen", "heygenai",
  "did", "didai",
  /* QA 9270369 B novel providers structured 58/256,
     caption 987/1920: NovelAI / Civitai / OpenArt /
     Photoroom / Kaiber / Descript / Pictory / ComfyUI /
     Fooocus / Z-Image / OpenSora leaked every surface.
     Same structural rule; spaced forms ride in the label
     variants below, glued forms are these tokens. The
     unknown-provider default further down means the NEXT
     novel provider cannot leak by absence either. */
  "novelai", "civitai", "openart", "openartai",
  "photoroom", "kaiber", "descript", "pictory",
  "comfyui", "fooocus", "zimage", "opensora",
  "lumaray", "ray3", "ray2",
  /* QA 5c718e5 B novel providers source/bare caption/
     attribution/strip 10-12/35 (CapCut / Remini / InVideo /
     FaceApp / Prisma / Tavus etc): provider-field and
     Made-with already defaulted ai, every other surface
     leaked by absence from the registry. GenAI-forward
     photo/video/avatar/voice/music/3D/product apps and
     models are one registry here; spaced forms ride in
     the label variants, glued forms are these tokens.
     Bare common words (captions/opus/flair/gamma) are
     NOT here -- only their provider compounds are. */
  "capcut", "capcutai", "remini", "reminiai", "invideo",
  "invideoai", "faceapp", "prisma", "prismaai", "tavus",
  "colossyan", "elai", "fliki", "veed", "veedio",
  "facetune", "facetuneai", "airbrush", "airbrushai",
  "luminar", "luminarneo", "skylum", "topaz", "topazai",
  "topazlabs", "gigapixel", "gigapixelai", "upscayl",
  "elevenlabs", "elevenlabsai", "suno", "sunoai", "udio",
  "meshy", "tripo", "tripoai", "freepik", "freepikai",
  "mystic", "freepikmystic", "reve", "reveimage",
  "hidream", "akool", "creatify", "arcads", "opusclip",
  "submagic", "captions", "captionsai", "letsenhance", "pixelcut",
  "claid", "claidai", "pebblely", "flairai", "boothai",
  "mokker", "oxolo", "steveai", "hourone", "deepbrain",
  "deepbrainai", "rephrase", "rephraseai", "youcam",
  "youcamperfect", "perfect365", "photodirector",
  "photoleap", "photoleapai", "motionleap", "videoleap",
  "epik", "meitu", "prequelai", "gradientai", "dawnai",
  "wonderai", "imagineai", "automatic1111", "a1111",
  "invokeai", "sdnext", "swarmui", "drawthings",
  "diffusionbee", "lumen5", "filmora", "wondershare",
  "powerdirector", "cyberlink", "dupdub", "murf",
  "murfai", "playht", "playai", "resemble", "resembleai",
  "wellsaid", "speechifyai", "lovo", "lovoai", "voicemod",
  "kitsai", "replicastudios", "cartesia", "humeai",
  "mubert", "soundraw", "aiva", "boomy", "stableaudio",
  "musicgen", "audiocraft", "riffusion", "loudly",
  "beatoven", "beatovenai", "soundful", "rodin",
  "hyper3d", "kaedim", "sloyd", "masterpiecex",
  "alpha3d", "lumagenie", "removalai", "cutoutpro",
  "cleanuppictures", "watermarkremover", "removebg",
  "jasperai", "copyai", "writesonic", "rytr",
  "designsai", "gammaai", "beautifulai", "chroma",
  "qwenimage", "hunyuanimage", "step1x", "omnigen",
  "januspro", "emu3", "lumadreammachine",
  "klingelements", "viduq2", "cogvideox5b", "veo31fast",
  "sora2pro", "capcutvideo", "reminiimage",
  /* QA 03b9af0 B novel/versioned/glued: Stable Video
     Diffusion resolved owner, Gen-3 Alpha none, Grok
     Imagine / DomoAI 2.0 leaked caption/attribution.
     Model-family compounds are registry tokens; spaced
     forms ride in the label variants, version/tier
     suffixes (Alpha/Beta) in the generic suffix. */
  "stablevideodiffusion", "stablecascade", "svdxt",
  "gen3", "gen3alpha", "gen4alpha", "gen4turbo",
  "runwaygen3alpha", "grokimagine", "domoai", "domo",
  "fluxkontext", "kontext", "qwenimageedit", "seededit",
  "nanobananapro", "flux2", "flux2pro", "ideogram3",
  "recraftv3", "leonardomotion", "pikalabs", "lumaai",
  "viggleai", "hedraai", "kaiberai", "genmoai",
  "haiperai", "morphai", "minimaxhailuo", "hailuo02",
  "kling21", "veo3fast", "gemini3proimage",
] as const;
/* Non-AI structural provider values (QA 9270369 B): the
   provider FIELD is a generation-provider slot, so any
   value outside this known non-generation set (owner
   library / stock library / social / website / storage /
   bare corporate names) defaults to ai in
   mediaSourceFromPersistedRecord and in generated SQL —
   an unknown provider can never resolve owner/stock by
   absence from the registry above. Single source: the
   SQL generator parses this list too. */
export const NON_AI_PROVIDER_CANONICAL_TOKENS = [
  "manual", "googledrive", "drive", "dropbox", "icloud",
  "onedrive", "unsplash", "pexels", "pixabay",
  "shutterstock", "getty", "gettyimages", "istock",
  "istockphoto", "dreamstime", "depositphotos",
  "adobestock", "envato", "instagram", "facebook",
  "website", "site", "brand", "brandasset", "owner",
  "uploaded", "user", "camera", "phone", "library",
  "kairo", "humaz", "internal", "local", "google",
  "googleplaces", "places", "cloudinary", "imgix", "s3",
  "storage", "adobe", "microsoft", "canva", "meta",
  "apple", "amazon", "alibaba", "none", "stock",
  "sample", "licensedstock", "template", "composite",
  "placeholder",
  /* QA 5c718e5 B legit non-AI provider over-block 23/41:
     photo storage / editing / messaging / scanner values
     (google-photos / lightroom / photoshop / whatsapp /
     scanner) resolved ai by the unknown-provider default
     and the Made-with structural shape. A legit provider
     is never ai unless explicit AI generation context
     (ai/genai/generative/generated/rendered) governs it
     -- "Made with Photoshop" is editing, "Photoshop AI" /
     "AI-generated in Photoshop" / "Generative Fill" is ai.
     Single source: SQL generator parses this list too. */
  "googlephotos", "googlephoto", "lightroom",
  "adobelightroom", "lightroomclassic", "photoshop",
  "adobephotoshop", "photoshopexpress", "whatsapp",
  "scanner", "scanned", "scan", "camscanner", "adobescan",
  "microsoftlens", "geniusscan", "snapseed", "vsco",
  "premiere", "premierepro", "adobepremiere",
  "adobepremierepro", "finalcut", "finalcutpro",
  "davinci", "davinciresolve", "imovie", "clipchamp",
  "gimp", "illustrator", "adobeillustrator", "indesign",
  "adobeindesign", "figma", "sketch", "adobexd",
  "affinity", "affinityphoto", "affinitydesigner",
  "procreate", "blender", "cinema4d", "houdini",
  "zbrush", "microsoftword", "word", "powerpoint",
  "microsoftpowerpoint", "keynote", "pages", "numbers",
  "excel", "microsoftexcel", "notion", "icloudphotos",
  "applephotos", "samsunggallery", "gallery", "photos",
  "photo", "image", "video", "media", "file",
  "screenshot", "screencapture", "screenrecording",
  "iphone", "android", "samsung", "googlepixel",
  "telegram", "signal", "messenger", "tiktok",
  "youtube", "twitter", "linkedin", "pinterest",
  "snapchat", "reddit", "discord", "slack", "teams",
  "zoom", "gmail", "outlook", "email", "mail",
  "messages", "imessage", "facetime", "box", "mega",
  "wetransfer", "bluetooth", "airdrop", "usb", "sdcard",
  "memorycard", "harddrive", "externaldrive", "nas",
  "server", "archive", "backup", "import", "imported",
  "export", "exported", "download", "downloaded",
  "unknown", "digital", "computer", "handmade",
  "homemade", "custommade", "tailormade", "selfmade",
  "usergenerated", "ownergenerated", "humangenerated",
  "manually", "ownertap", "inferred", "menuphoto",
  "jsonld", "microdata", "domain", "other", "misc",
  "miscellaneous", "external", "thirdparty", "partner",
  "vendor", "supplier", "client", "customer", "staff",
  "team", "photographer", "videographer", "designer",
  "artist", "creator", "agency", "freelancer",
  "contractor", "employee", "member", "guest",
  "visitor", "resident", "local", "original",
  "authentic", "genuine", "natural", "traditional",
  "folder", "device", "phone", "tablet", "desktop",
  "laptop", "social", "platform", "service", "tool",
  "app", "software", "editor", "editing", "retouched",
  "filtered", "cropped", "resized", "compressed",
  "converted", "processed", "enhanced", "restored",
  "bluesky", "mastodon", "threads", "substack", "medium",
  "wordpress", "blogger", "tumblr", "flickr", "behance",
  "dribbble", "soundcloud", "spotify", "vimeo", "twitch",
  "quora", "wikipedia", "tripadvisor", "booking",
  "airbnb", "expedia", "yelp", "trustpilot", "bing",
  "yahoo", "duckduckgo", "safari", "chrome", "firefox",
  "opera", "brave", "huntermodel", "preferencetopic",
  "agentreach", "discoveryplan",
  /* QA 03b9af0 B legit relief 53/374: Capture One /
     DxO / darktable / Krita / Audacity / OBS / ShareX /
     pCloud / Proton / Synology resolved ai by the
     unknown-provider default. Photo-editor, audio,
     screen-capture and storage tools are legit
     provenance, never ai without explicit AI
     generation context governing them. Spaced forms
     ride in LEGIT_PROVIDER_LABEL_VARIANTS; unknown
     tools of the same classes relieve by class shape
     in isLegitProviderValue. */
  "captureone", "captureonepro", "dxo", "dxophotolab",
  "photolab", "dxopureraw", "pureraw", "darktable",
  "krita", "audacity", "obs", "obsstudio", "sharex",
  "pcloud", "proton", "protondrive", "protonmail",
  "synology", "synologydrive", "qnap", "backblaze",
  "idrive", "tresorit", "filen", "koofr", "internxt",
  "nextcloud", "owncloud", "seafile", "synccom",
  "spideroak", "crashplan", "carbonite", "livedrive",
  "sugarsync", "mediafire", "transfernow",
  "swisstransfer", "fromsmash", "filemail", "sendgb",
  "reaper", "garageband", "logicpro", "ableton",
  "abletonlive", "protools", "cubase", "cakewalk",
  "studioone", "flstudio", "ocenaudio", "wavepad",
  "goldwave", "soundforge", "adobeaudition", "audition",
  "wavelab", "samplitude", "hindenburg", "snagit",
  "camtasia", "greenshot", "lightshot", "screenpal",
  "screencastomatic", "bandicam", "streamlabs",
  "xsplit", "shadowplay", "snippingtool", "inkscape",
  "paintnet", "painttoolsai", "clipstudiopaint",
  "corelpainter", "artrage", "rebelle", "sketchbook",
  "medibang", "firealpaca", "xnview", "irfanview",
  "faststone", "acdsee", "on1", "on1photoraw",
  "rawtherapee", "digikam", "shotwell", "xnconvert",
  "handbrake", "shutterencoder", "ffmpeg", "vlc",
  "kdenlive", "shotcut", "openshot", "avidemux",
  "exiftool", "lightzone", "filmulator", "ansel",
  "affinitypublisher", "scribus", "coreldraw", "corel",
  "xara", "lunacy", "penpot", "photopea", "vectr",
  "gravitdesigner", "quarkxpress",
  /* QA 6dfffc7 B legit version/vendor relief: camera /
     device vendor names are legit owner provenance, and
     a legit tool/vendor with a version or model tail
     (Capture One 16.5, Lightroom 7.2, Canon EOS R5,
     Sony A7 IV) is the same legit provider -- never ai
     by the unknown-provider default. Version/model
     tails strip in isLegitProviderValue and in SQL
     LEGIT_SHAPE; an unknown provider with a version
     (Velmora 2.0) has no legit base and stays ai. */
  "canon", "canoneos", "nikon", "sony", "sonyalpha",
  "fujifilm", "hasselblad", "leica", "panasonic",
  "lumix", "olympus", "omsystem", "gopro", "goprohero",
  "dji", "djiosmo", "phaseone", "pentax", "ricoh",
  "sigma", "tamron", "insta360", "zeiss", "voigtlander",
  "samyang", "tokina", "godox", "profoto", "manfrotto",
  "peakdesign", "appleiphone", "samsunggalaxy",
  "iphone", "ipad", "galaxy", "pixel", "panasoniclumix",
  /* QA 5a107cc B legit camera/storage over-block:
     Canon EOS R6 Mark II / PowerShot / Sigma fp L /
     Seagate / WD / SanDisk / Lexar / Kingston resolved
     ai by the unknown-provider default. Camera lines
     and storage vendors are legit owner provenance,
     never ai without explicit AI context. */
  "powershot", "canonpowershot", "eos", "seagate",
  "wd", "westerndigital", "sandisk", "lexar", "lexarjumpdrive", "jumpdrive", "sonytough",
  "kingston", "crucial", "micron", "toshiba",
  "kioxia", "transcend", "lacie", "angelbird",
  "delkin", "prograde", "gtechnology", "verbatim",
  "adata", "pny", "corsair", "samsungssd",
  /* QA 7178401 B legit storage product names resolved
     ai: Samsung T7 Shield / ProGrade Digital / Toshiba
     Canvio are storage product lines, never ai without
     explicit AI generation context. */
  "canvio", "progradedigital", "toshibacanvio",
  "samsungt7", "samsungt7shield", "t7shield",
  /* QA 76d812c B legit storage: ProGrade Iridium /
     Toshiba Canvio Advance / Samsung product lines
     resolved ai/stock by unknown-provider default. */
  "progradeiridium", "progradecobalt", "canvioadvance",
  "toshibacanvioadvance", "toshibacanvioflex",
  "toshibacanviobasics", "samsungt9", "samsungt9shield",
  "t9shield", "samsungt5", "samsungportablessd",
  "portablessd", "samsung990pro", "samsung980pro",
  /* Loop34 B glued-ai-suffix guard: place/common
     words ending in "ai" are never an AI claim
     (Dubai/Bonsai/Samurai/Hawaii/Shanghai/Mumbai/
     Chennai), exactly as a legit provider value. */
  "dubai", "bonsai", "samurai", "hawaii", "shanghai",
  "mumbai", "chennai", "thai", "chai",
] as const;
const NON_AI_PROVIDER_CANONICAL = new Set<string>(
  NON_AI_PROVIDER_CANONICAL_TOKENS);
/* Legit provider relief + unknown-provider default
   (QA 5c718e5 B): parity on every surface means the
   provider-field default (unknown = ai, never owner)
   and the legit relief (storage/editing/messaging/
   scanner = never ai without explicit AI generation
   context) apply identically to source, bare caption,
   attribution and strip. A legit provider value is
   recognised canonical/spaced; explicit context is an
   ai/genai/generative/synthetic/generated/rendered
   token governing it. An unknown value in a provenance
   context (source/provider field, Source/Credit label,
   attribution, bare label line beside caption content)
   defaults to ai when it is provider-shaped -- camel
   brand, provider suffix, capitalised brand token, or
   a single non-generic token in the source field --
   and never resolves owner/stock by absence. Person
   names (two plain Title-case words), towns, common
   caption words and generic source vocabulary never
   match. SQL generator emits the same shapes. */
export const LEGIT_PROVIDER_LABEL_VARIANTS = String.raw`google photos|adobe lightroom|lightroom classic|adobe photoshop|photoshop express|adobe scan|microsoft lens|genius scan|premiere pro|adobe premiere(?: pro)?|final cut(?: pro)?|davinci resolve|adobe illustrator|adobe indesign|affinity photo|affinity designer|affinity publisher|microsoft word|microsoft powerpoint|microsoft excel|icloud photos|apple photos|samsung gallery|screen ?shot|screen capture|screen recording|google drive|google places|licensed stock|stock photo|sample imagery|capture one(?: pro)?|dxo(?: photolab| pure ?raw)?|obs studio|proton drive|proton mail|synology drive|logic pro|ableton live|pro tools|fl studio|studio one|clip studio paint|paint tool sai|corel painter|corel ?draw|adobe audition|on1 photo raw|paint\.net|phase one|om system|canon eos|nikon z|sony alpha|fujifilm x|apple iphone|samsung galaxy|google pixel|gopro hero|dji osmo|panasonic lumix|canon powershot|powershot|sigma fp|wd my passport|my passport|western digital|seagate|san ?disk|lexar|kingston|canon eos r|eos r|samsung t[579](?: shield)?|t[579] shield|samsung portable ssd(?: t[579])?|samsung (?:990|980) pro|prograde(?: digital| iridium| cobalt)?|toshiba canvio(?: basics| flex| advance)?|canvio(?: basics| flex| advance)?|kingston canvas select(?: plus)?|canvas select(?: plus)?|lexar jumpdrive(?: plus)?|jumpdrive(?: plus)?|sony tough(?: card)?`;
/* Legit tool CLASS shape (QA 03b9af0 B unknown default
   over-blocks legit class): an unknown tool whose name
   carries its class -- photo/image/video/audio/screen
   editor/recorder/capture, raw converter, cloud/file
   storage/drive/backup, digital audio workstation --
   is a legit editing/storage tool, never ai, unless
   explicit AI generation context governs it ("AI photo
   editor", "Foo AI editor", "image generator" stay
   ai: generator/generative/diffusion are not class
   words here). Single source: SQL generator parses
   this pattern too. */
export const LEGIT_CLASS_LABEL_VARIANTS = String.raw`(?:photo|image|picture|video|audio|sound|screen|media|raw|graphic|graphics|design|document|text|file|cloud|online|backup|digital audio|music|voice|podcast)[- ](?:editor|editing|recorder|recording|capture|converter|manager|viewer|organizer|organiser|software|app|tool|tools|suite|storage|drive|backup|sync|hosting|sharing|transfer|workstation|processor|management)|screen[- ](?:recorder|capture|recording)|digital audio workstation|raw[- ](?:converter|processor|editor)|photo[- ](?:editor|management|organizer|organiser)|cloud[- ](?:storage|drive|backup)|file[- ](?:storage|sharing|transfer|manager|hosting)|audio[- ](?:editor|workstation|recorder)|video[- ](?:editor|recorder|capture)`;
const LEGIT_CLASS_LABEL = new RegExp(
  String.raw`^(?:[\p{L}][\p{L}\p{N}.-]*(?: [\p{L}][\p{L}\p{N}.-]*){0,2} )?(?:${LEGIT_CLASS_LABEL_VARIANTS})(?: (?:pro|plus|studio|app|software|suite|tool))?$`,
  "iu");
/* Person-name tokens for labelled-credit relief
   (QA 03b9af0 B): "Photo by Jane Doe" / "Credit: Maria
   Garcia" is a photographer credit, never ai, while
   "Image by Zynthora" / "Credit: Foo Bar" is an
   unknown provider in a media context and defaults
   ai. A two/three-word plain Title-case name whose
   first or last word is a known given name/surname
   is a person; provider suffixes (AI/Labs/Studio),
   camel brands and digits override. Single source:
   SQL generator parses this list for its labelled
   shape guard. */
export const PERSON_NAME_TOKENS = [
  "jane", "john", "mary", "maria", "anna", "sarah",
  "emma", "olivia", "sophia", "lucia", "carmen", "rosa",
  "joseph", "david", "michael", "james", "robert",
  "paul", "mark", "luke", "peter", "andrew", "thomas",
  "george", "frank", "charles", "henry", "jack", "leo",
  "max", "sam", "ben", "tom", "tim", "kim", "amy",
  "sue", "ann", "eve", "ida", "mia", "zoe", "ava",
  "ella", "lily", "ruby", "grace", "faith", "hope",
  "joy", "rose", "violet", "daisy", "poppy", "holly",
  "ivy", "fern", "opal", "pearl", "amber", "crystal",
  "doe", "smith", "brown", "taylor", "wilson", "davies",
  "evans", "roberts", "walker", "wright", "thompson",
  "white", "hughes", "edwards", "green", "hall", "wood",
  "harris", "martin", "clarke", "lewis", "young",
  "king", "baker", "adams", "nelson", "hill", "campbell",
  "mitchell", "carter", "gomez", "phillips", "turner",
  "torres", "parker", "collins", "stewart", "flores",
  "morris", "nguyen", "murphy", "rivera", "cook",
  "rogers", "morgan", "peterson", "cooper", "reed",
  "bailey", "bell", "kelly", "howard", "ward", "cox",
  "diaz", "richardson", "watson", "brooks", "bennett",
  "gray", "reyes", "cruz", "myers", "long", "foster",
  "sanders", "ross", "morales", "powell", "sullivan",
  "russell", "ortiz", "jenkins", "gutierrez", "barnes",
  "fisher", "garcia", "rossi", "borg", "camilleri",
  "vella", "farrugia", "zammit", "grech", "micallef",
  "agius", "muscat", "spiteri", "azzopardi", "galea",
  "bonello", "caruana", "attard", "buttigieg", "deguara",
  "falzon", "gatt", "mercieca", "pace", "portelli",
  "sammut", "schembri", "sciberras", "tabone", "xuereb",
  "zahra", "zerafa", "khan", "ahmed", "ali", "hassan",
  "ibrahim", "mohamed", "patel", "sharma", "singh",
  "kumar", "novak", "kowalski", "mueller", "schmidt",
  "fischer", "weber", "meyer", "wagner", "becker",
  "hoffmann", "schulz", "dupont", "moreau", "laurent",
  "simon", "michel", "lefebvre", "leroy", "roux",
  "bernard", "morel", "fournier", "girard", "bonnet",
  /* QA bb66961 B legit person relief: Elena Petrova
     resolved ai/stock -- given/surname lexicon is
     international, and surname morphology below
     (PERSON_SURNAME_SUFFIX) covers the class. */
  "elena", "ivan", "olga", "dmitri", "dmitry", "natasha",
  "natalia", "sergei", "sergey", "alexei", "alexey",
  "mikhail", "nikolai", "vladimir", "boris", "yuri",
  "andrei", "andrey", "pavel", "anton", "oleg", "igor",
  "tatiana", "ekaterina", "irina", "svetlana", "marina",
  "oksana", "yulia", "julia", "anna", "katya", "anya",
  "petrova", "petrov", "smirnova", "smirnov", "ivanova",
  "ivanov", "kuznetsova", "popova", "popov", "sokolova",
  "lebedeva", "kozlova", "novikova", "morozova",
  "volkova", "volkov", "vasilieva", "fedorova",
  "mikhailova", "egorova", "nikolaeva", "orlova",
  "andreeva", "makarova", "nikitina", "zakharova",
  "yuki", "kenji", "hiroshi", "akira", "sakura", "haruka",
  "tanaka", "sato", "suzuki", "takahashi", "watanabe",
  "yamamoto", "nakamura", "kobayashi", "ito", "kato",
  "priya", "arjun", "ananya", "rohan", "kavita", "vikram",
  "neha", "rahul", "pooja", "amit", "sneha", "karan",
  "nair", "mehta", "reddy", "iyer", "menon", "pillai",
  "omar", "layla", "fatima", "yusuf", "aisha", "hassan",
  "haddad", "mansour", "nasser", "aziz", "karim", "salim",
  "wei", "li", "wang", "zhang", "liu", "chen", "yang",
  "huang", "zhou", "wu", "xu", "sun", "hu", "zhu",
  "minjun", "seoyeon", "jiwoo", "hyun", "kim", "park",
  "choi", "kang", "cho", "yoon", "shin", "jang",
  "piotr", "pawel", "krzysztof", "tomasz", "marcin",
  "nowak", "kowalska", "wisniewski", "wojcik", "lewandowski",
  "hans", "pierre", "jean", "jacques", "michel", "alain",
  "giuseppe", "giovanni", "antonio", "francesco", "alessandro",
  "lorenzo", "matteo", "andrea", "marco", "luca", "davide",
  "jose", "juan", "manuel", "antonio", "francisco", "javier",
  "carlos", "miguel", "rafael", "fernando", "alejandro",
  "lars", "erik", "anders", "mikael", "johan", "per",
  "larsson", "andersson", "johansson", "karlsson", "nilsson",
  "matti", "juhani", "antti", "mikko", "korhonen", "virtanen",
  "makinen", "nieminen", "hamalainen", "laine", "jarvinen",
  /* QA 5a107cc B legit person 10/30: given/surname
     lexicon is international across Europe, Africa,
     Middle East, South/East Asia, Latin America and
     Oceania; surname morphology + particle/Mac/O'
     shapes below cover the class beyond the lexicon. */
  "sofia", "ingrid", "kwame", "amara", "zainab",
  "katarzyna", "mihai", "freya", "soren", "aino",
  "eero", "janos", "eszter", "petr", "lucie",
  "giorgi", "nino", "aram", "lilit", "chidi",
  "ngozi", "sipho", "thandiwe", "aroha", "wiremu",
  "santiago", "valentina", "diego", "camila",
  "lucas", "beatriz", "joao", "ines", "pieter",
  "sanne", "jan", "marie", "sean", "aoife",
  "callum", "eilidh", "rhys", "cerys", "hamish",
  "emil", "ida", "noah", "elin", "mikael",
  "sanna", "tomas", "eva", "bela", "zoltan",
  "viktor", "luka", "mario", "stefan", "milica",
  "georgi", "ion", "akira", "bjorn", "mateo",
  "astrid", "frederik", "mathilde", "kasper",
  "emilia", "oskar", "albin", "wilma", "hugo",
  "alma", "elias", "venla", "onni", "aada",
  "mateusz", "zofia", "jakub", "maja", "filip",
  "hanna", "adam", "natalia", "michal", "agnieszka",
  "vaclav", "tereza", "ondrej", "katerina", "martin",
  "zuzana", "lukas", "barbora", "david", "petra",
  "balazs", "reka", "gabor", "dora", "attila",
  "nikolett", "tamas", "agnes", "laszlo", "judit",
  "bogdan", "andreea", "razvan", "ioana", "cristian",
  "elena", "marius", "anca", "florin", "roxana",
  "nikola", "milena", "dragan", "jelena", "marko",
  "ana", "ivan", "petar", "marija", "stjepan",
  "ivana", "tomislav", "katarina", "ante", "lucija",
  "dimitar", "maria", "stoyan", "desislava", "plamen",
  "krasimira", "georgi", "todor", "margarita", "veselin",
  "tigran", "anahit", "hayk", "siranush", "vahagn",
  "nune", "arman", "lusine", "davit", "mariam",
  "levan", "tamar", "zaza", "ketevan", "irakli",
  "salome", "besik", "natia", "goga", "maia",
  "adeyemi", "okafor", "mensah", "alami", "coppola",
  "bergman", "kierkegaard", "kovacs", "nagy", "kovac",
  "beridze", "eze", "dlamini", "nkosi", "ngata",
  "parata", "rojas", "silva", "santos", "pereira",
  "almeida", "dubois", "murphy", "williams", "jones",
  "bergstrom", "svoboda", "bartok", "kodaly", "orban",
  "modric", "mandzukic", "horvat", "jovanovic",
  "petrovic", "kapanadze", "hakobyan", "grigoryan",
  "farouk", "zahra", "haddad", "mansour", "nasser",
  "aziz", "karim", "salim", "hossain", "rahman",
  "islam", "akter", "begum", "chowdhury", "das",
  "ghosh", "bose", "sen", "roy", "dey",
  "fernando", "perera", "silva", "bandara", "kumara",
  "adebayo", "oluwaseun", "adeola", "babajide",
  "folake", "temilade", "ayodele", "olufemi",
  "mutiso", "wanjiku", "kamau", "njeri", "otieno",
  "achieng", "mwangi", "wambui", "karanja", "nyambura",
  "tesfaye", "bekele", "alemayehu", "tadesse",
  "haile", "gebremedhin", "woldu", "berhane",
  "ndlovu", "khumalo", "maseko", "moyo", "ncube",
  "dube", "sibanda", "mpofu", "zulu", "botha",
  "pretorius", "vanwyk", "duplessis", "fourie",
  "ngata", "henare", "rangi", "mikaere", "mere",
  "tane", "hana", "rawiri", "aroha", "nikau",
  "oliveira", "souza", "costa", "rodrigues",
  "ferreira", "gomes", "martins", "araujo",
  "ribeiro", "carvalho", "teixeira", "moreira",
  "gonzalez", "rodriguez", "fernandez", "lopez",
  "martinez", "sanchez", "perez", "gomez",
  "ruiz", "hernandez", "diaz", "moreno",
  "alvarez", "munoz", "romero", "alonso",
  "gutierrez", "navarro", "torres", "dominguez",
  "vasquez", "ramos", "reyes", "herrera",
  "medina", "castro", "ortiz", "nunez",
  "mendez", "chavez", "guerrero", "rojas",
  "delgado", "ortega", "vega", "ortiz",
  /* Loop34 B: "Ai Weiwei" is a person credit, never
     an AI claim (ai-first person guard). */
  "weiwei",
] as const;
/* Surname morphology class (QA bb66961 B): a plain
   Title-case two/three-word credit whose surname
   carries a family-name suffix (Slavic -ova/-ov/-ski,
   Greek -opoulos, Nordic -sen/-son, Iberian -ez,
   Armenian -ian, Georgian -shvili/-adze, Ukrainian
   -enko/-chuk, Balkan -vic/-vich, Finnish -nen) is a
   person credit, never an unknown provider. Foo Bar
   carries no surname shape and stays ai. Single
   source: SQL generator parses this pattern. */
export const PERSON_SURNAME_SUFFIX = String.raw`(?:ova|eva|ina|ovna|evna|ov|ev|ski|ska|sky|skaya|opoulos|opoulou|akis|ides|sen|son|sson|nen|ez|az|oz|ian|yan|adze|shvili|dze|enko|chuk|vich|vic|ic|ich|wicz|czyk|escu|eanu|oglou|zade|zadeh|pour|nejad|aitis|auskas|onis|dottir|man|mann|berg|strom|lund|holm|qvist|gren|dahl|gaard|gard|vik|stad|land|bakken|haug|nes|rud|ola|etta|ini|etti|ucci|elli|ardi|etti|ucci|akis|idis|opoulos|opoulou|eira|eida|ois|aux|eaux|ault|ac|ek|ik|uk|ak|tok|daly|ban|ric|kic|yemi|mini|for|sah|ami)`;
const PERSON_NAME = new Set<string>(PERSON_NAME_TOKENS);
const LEGIT_PROVIDER_LABEL = new RegExp(
  String.raw`^(?:${LEGIT_PROVIDER_LABEL_VARIANTS}|${[...NON_AI_PROVIDER_CANONICAL].sort((a, b) => b.length - a.length).join("|")})$`, "i");
function canonicalOf(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}
function hasExplicitAiContext(value: string): boolean {
  const tokens = value.toLowerCase().split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (tokens.some((token) => ["ai", "genai", "generative",
    "synthetic", "generated", "rendered", "diffusion",
    "synthesised", "synthesized", "fabricated",
    "simulated", "algorithmic", "computational",
    "procedural", "parametric", "latent", "transformer",
    "gan", "virtual", "artificial", "automated",
    "computed", "calculated", "invented", "imagined",
    "hallucinated", "aigenerated", "genaigenerated"]
    .includes(token)))
    return true;
  // Spaced-AI tail ("Foo A I", "A I generated").
  if (tokens.some((token, i) => token === "a"
    && tokens[i + 1] === "i")) return true;
  if (tokens.some((token, i) => token === "artificial"
    && tokens[i + 1] === "intelligence")) return true;
  if (tokens.some((token, i) => token === "machine"
    && ["made", "generated", "created", "rendered"]
      .includes(tokens[i + 1] ?? ""))) return true;
  if (tokens.some((token, i) => token === "neural"
    && ["generated", "created", "made", "rendered",
      "image", "photo", "media", "artwork"]
      .includes(tokens[i + 1] ?? ""))) return true;
  const canonical = canonicalOf(value);
  return canonical.includes("aigenerated")
    || canonical.includes("genai")
    || canonical.includes("generativefill")
    || canonical.includes("generativeexpand")
    || canonical.includes("machinegenerated")
    || canonical.includes("computergenerated")
    || canonical.includes("digitallygenerated")
    || canonical.includes("foundationmodel")
    || canonical.includes("generativefill")
    || canonical.includes("virtualpresenter")
    || canonical.includes("digitalspokesperson")
    || canonical.includes("virtualhost")
    || canonical.includes("virtualstylist")
    || canonical.includes("digitalhost")
    || canonical.includes("digitalstylist")
    || canonical.includes("digitallysimulated")
    || canonical.includes("cgirender");
}

/* Label separator/synonym CLASS (QA bb66961 B unknown-
   provider strings not-ai: separators ; , » @ # :: ||
   => etc, synonyms Content credit/Attributed/Image
   source/Provided/Supplied/Sourced/Shot by). A
   separator is not semantics: ANY punctuation run
   between a provenance label and its tail is the same
   labelled slot, and the label head is a synonym
   class -- (media noun)? credit/source/attribution/
   courtesy/provider (+ line), attributed to, and
   provision/capture/generation verbs (provided/
   supplied/sourced/shot/photographed/captured/taken/
   filmed/recorded/generated/created/made/rendered/
   produced/...) governing by/from/via/with/using.
   Person/legit/generic/sentence relief is unchanged.
   OLD PATH DISABLED: separator list — – - : | / · • = ~
   and Credit/Source/Image-by heads only, so Credit;
   Velmora / Shot by Velmora leaked owner/stock.
   Single source: SQL generator emits the same class. */
export const LABEL_SEPARATOR = String.raw`[ \t]*(?:[^\p{L}\p{N}\s]+[ \t]*)+`;
export const LABEL_MEDIA_HEAD = String.raw`(?:image|images|photo|photos|photograph|photographs|picture|pictures|visual|visuals|media|artwork|video|clip|avatar|render|illustration|graphic|photography|imagery|art|design|creative|content|post|social|footage|reel)`;
export const LABEL_CREDIT_HEAD = String.raw`(?:(?:${LABEL_MEDIA_HEAD}[ \t]+)?(?:credit|credits|source|attribution|provider|model|tool|generator|platform|engine|renderer|render[ \t]+engine|generation|creation|creation[ \t]+tool|creator[ \t]+tool|ai[ \t]+(?:tool|platform|provider|model|generator|engine)|software|app|application|system|service|camera|storage|drive|lens|device)(?:[ \t]+(?:line|text|note|name))?|(?:generated|rendered|created|synthesised|synthesized|fabricated|simulated)(?=${LABEL_SEPARATOR})|attributed)`;
/* Default-deny provenance heads (loop24 Slice B):
   an unknown tail in an acquisition/provision/
   source/credit slot is stock, in a generation/
   disclosure/provider slot is ai -- never owner by
   absence from a synonym list. Explicit stock heads
   are third-party whoever the tail names; credit
   heads relieve on a person/legit tail. Single
   source: SQL generator parses these patterns and
   emits them in 0087. */
export const DEFAULT_DENY_STOCK_HEAD = String.raw`(?:vendor|partner|rights|usage|ownership|owner|holder|ip[ \t]+owner|copyright[ \t]+holder|origin|origins|provenance|contractor|subcontractor|acquisition|fulfilment|fulfillment|provisioning|publication|republication|circulation|repost|cross[- ]post|asset[ \t]+source|file[ \t]+source|upload[ \t]+source|asset|download|upload|file|(?:image|photo|photograph|picture|media|visual|content|artwork)[ \t]+(?:origin|provenance|ownership|vendor|partner))`;
export const DEFAULT_DENY_CREDIT_HEAD = String.raw`(?:photographer|videographer|creator|artist|editor|director|producer|production|studio|consultant|specialist|acknowledging|hat[ \t]+tip|shoutout|shout[- ]out|special[ \t]+thanks)`;
export const DEFAULT_DENY_MEDIA_MODIFIER = String.raw`(?:external|outside|vendor|partner|press|gallery|guest|catalogue|catalog|repository|pool|vault|inventory|collection|creator|influencer|ambassador|sponsor|affiliate|crowdsourced|crowd[- ]sourced|ugc|commercial|promotional|marketing|campaign|publicity|pr|authorised|authorized|approved|verified|cleared|sponsored|provisioned|transferred|reused|repurposed|reposted|forwarded)`;
export const DEFAULT_DENY_DISCLOSURE_ADJECTIVE = String.raw`(?:algorithmic|computational|procedural|parametric|latent|transformer|gan|virtual|artificial|automated|computed|calculated|fabricated|simulated|invented|imagined|dreamed|hallucinated|synthesised|synthesized)`;
/* External-provenance class (loop25 Slice B, QA
   d72b24e): unknown/external/contributor/press/
   courtesy/partner/asset/not-disclosed provenance
   is labelled stock, never owner -- owner is ONLY
   an explicit user upload/replace proven ref, AI
   only explicit generate/disclosure. Contributor/
   press-kit/brand-partner/marketing-asset heads
   are third-party whoever the tail names (person
   included); a not-disclosed/stated tail is
   unknown provenance, never a sentence relief;
   neural-network is AI disclosure. Single source:
   SQL generator parses these patterns and emits
   them in successor migration 0088 (0066-0087
   byte-identical). OLD PATH DISABLED: these heads
   fell through to owner refs ("Your photo"). */
export const EXTERNAL_PROVENANCE_HEAD = String.raw`(?:(?:anonymous|external|guest|outside|unattributed|unknown)[ \t]+(?:contributors?|supplier|vendor|partner)|contributors?|press[ \t]+(?:kit|pack|release)|media[ \t]+kit|(?:brand|marketing|external|press)[ \t]+partner|(?:marketing|commercial|promotional|campaign|external|press|media)[ \t]+assets?|brand[ \t]+assets?)`;
export const NOT_DISCLOSED_TAIL = String.raw`(?:not[ \t]+(?:disclosed|stated|specified|named|credited|identified|revealed|provided|given|known|available|listed)|undisclosed|unstated|unspecified|uncredited|withheld)`;
export const NEURAL_NETWORK_DISCLOSURE = String.raw`neural[ \t]+(?:network|net)(?:[ \t]+(?:image|images|photo|photos|photograph|photographs|visual|visuals|media|artwork|art|illustration|render|picture|pictures|graphic|avatar|video|clip|reel|photography|imagery|design|creative|content|post|footage|asset|generated|model))?`;
/* External/AI cue class (loop28 Slice B realistic
   QA; loop27 QA a7d4c23): supplier/manufacturer/
   tourism-board/booking-platform/guest/diner/
   blogger/developer/architect/seller/portal/
   delivery/client-selfie actor shapes are stock;
   virtual/digital host/stylist, digitally
   simulated and CGI render shapes are ai; loop27
   handout/web/presenter shapes retained -- whoever
   the tail names, person included, in-house/legit
   relief only with no external/AI cue. Successor
   migration 0091 (0066-0090 byte-identical).
   partner/courtesy/PR-kit/publicity/unnamed/
   anonymous/community/collateral/no-credit/
   external/not-our/illustrative/placeholder/
   reference/thanks shapes are stock whoever the
   tail names (person included); neural-model/
   software-avatar/CGI/generative/virtual/
   digital-human shapes are ai. Owner only proven
   explicit upload/replace ref; legit person/
   camera/storage/in-house relief only with no
   external cue. Single source: SQL generator
   parses these patterns (CUE_* placeholders
   expanded there) and emits them in successor
   migration 0091 (0066-0090 byte-identical).
   OLD PATH DISABLED: these heads fell through to
   owner refs ("Your photo"). */
export const CUE_MEDIA_NOUN = String.raw`(?:images?|photos?|photographs?|visuals?|media|artwork|content|footage|videos?|clips?|reels?|avatars?|illustrations?|stills?|shots?|posts?|art|handouts?|placeholders?|venues?|developers?|guests?|members?)`;
export const CUE_LEGIT_GUARD = String.raw`(?:our|your|in[ \t]+house|internal|the[ \t]+(?:team|staff|owner|photographer|videographer|studio|agency|brand)|google|lexar|sony|kingston|canon|nikon|leica|fujifilm|panasonic|olympus|gopro|dji|ricoh|sigma|seagate|western|sandisk|verbatim|transcend|lacie|dropbox|icloud|onedrive|pcloud|synology|dxo|capture|prograde|toshiba|samsung|photoshop|lightroom|whatsapp|telegram|scanner|snapseed|vsco|premiere|davinci|gimp|figma|procreate|blender|notion|gallery|drive|photos|camera|phone|iphone|android)(?:[^a-z0-9]|$)`;
export const EXTERNAL_CUE_STOCK = String.raw`(?:(?:partner|publicity|community|collateral|external|anonymous|unnamed|unattributed|unknown|illustrative|illustrated|placeholder|reference|guest|supplier|vendor|press|pr|media|web|internet|online|stock|public[ \t]+relations|marketing|commercial|promotional|campaign|sales|third[ \t]+party|outside|contributor|influencer|ambassador|sponsor|affiliate|crowdsourced|ugc|generic|representative|example|demo|mockup|mock|conceptual|concept|typical|shared|reposted|reshared|borrowed|supplied|provided|sourced|submitted|contributed|stock[ \t]+like)(?:'s)?[ \t-]+${CUE_MEDIA_NOUN}(?!(?:[^a-z0-9]+|[ \t]+(?:by|from|via|of)[ \t]+)(?:our|your|internal|in[ \t]+house|the[ \t]+team)(?:[^a-z0-9]|$))(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|(?:partner|community|external|guest|contributor|creator|influencer|ambassador|sponsor|affiliate|crowdsourced|ugc|user|customer|client|member|venue|developer|web|internet|online)[ \t-]+(?:contributor|creator|photographer|videographer|supplier|vendor|partner|sourced|supplied|provided|submitted|generated|contributed|reposted|reshared|repost|reshare)[ \t]+${CUE_MEDIA_NOUN}(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|(?:${CUE_MEDIA_NOUN}[ \t]+)?${CUE_MEDIA_NOUN}[ \t]+(?:courtesy|thanks[ \t]+to)(?:[ \t]+(?:of|from|by|via)[ \t]+|[ \t]*[^a-z0-9 \t]+[ \t]*|[ \t]+)(?!(?:(?:of|from|by|via|to)[ \t]+)?${CUE_LEGIT_GUARD}).+|(?:${CUE_MEDIA_NOUN}[ \t]+)?${CUE_MEDIA_NOUN}[ \t]+(?:supplied|provided|sourced|shared|reposted|borrowed|submitted|contributed)(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|${CUE_MEDIA_NOUN}[ \t]+(?:from|via|by|on|found[ \t]+on|found|taken[ \t]+from|sourced[ \t]+from|downloaded[ \t]+from)[ \t]+(?:our[ \t]+|the[ \t]+|a[ \t]+|an[ \t]+)?(?:partner|community[ \t]+members?|community|external|supplier|vendor|press|publicity|collateral|contributor|guest|venue|developer|web|internet|online)(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|${CUE_MEDIA_NOUN}[ \t]+(?:is[ \t]+|are[ \t]+)?not[ \t]+(?:ours|mine|owned|actual|real)(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|(?:${CUE_MEDIA_NOUN}[ \t]+)?courtesy(?:[ \t]+(?:of|from|by|via)[ \t]+|[ \t]*[^a-z0-9 \t]+[ \t]*|[ \t]+)(?!(?:(?:of|from|by|via|to)[ \t]+)?${CUE_LEGIT_GUARD}).+|(?:special[ \t]+|with[ \t]+)?thanks(?:[ \t]+to[ \t]+|[ \t]*[^a-z0-9 \t]+[ \t]*|[ \t]+(?!(?:for|everyone|all)(?:[^a-z0-9]|$)))(?!(?:(?:of|from|by|via|to)[ \t]+)?${CUE_LEGIT_GUARD}).+|thank[ \t]+you(?:[ \t]+to[ \t]+|[ \t]*[^a-z0-9 \t]+[ \t]*|[ \t]+(?!(?:for)(?:[^a-z0-9]|$)))(?!(?:(?:of|from|by|via|to)[ \t]+)?${CUE_LEGIT_GUARD}).+|(?:hat[ \t]+tip|shoutout|shout[ \t]+out)(?:[ \t]+to[ \t]+|[ \t]*[^a-z0-9 \t]+[ \t]*|[ \t]+)(?!(?:(?:of|from|by|via|to)[ \t]+)?${CUE_LEGIT_GUARD}).+|(?:credit|credits|source|attribution|provenance|origin|image|photo|photograph|picture|media|visual|content|artwork|photography|imagery|avatar|render|illustration|graphic|footage|video|clip|reel)(?:[ \t]*[^a-z0-9 \t]+[ \t]*|[ \t]+(?:to|of|by|from|via)[ \t]+)(?:partner|publicity|community|collateral|external|anonymous|unnamed|unattributed|unknown|illustrative|placeholder|reference|courtesy|pr|press|guest|supplier|vendor|web|internet|online|handout|illustration|third[ \t]+party|no[ \t]+(?:credit|attribution)|none|not[ \t]+(?:disclosed|stated|named|credited|given)|undisclosed|uncredited|withheld)(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|(?:partner|publicity|collateral|illustrative|placeholder|reference|anonymous|unnamed|unattributed|external|unknown|courtesy|guest|supplier|vendor|press|community|web|internet|online)(?:[ \t]*[^a-z0-9 \t]+[ \t]*.+|[ \t]+(?:supplied|provided|submitted|content|material|materials|asset|assets|kit|pack|shot|still|stills|temporary|temp|interim|repost|reshare)(?:[^a-z0-9 \t]+.+|[ \t]+.+)?)?|pr[ \t]+(?:kit|pack|photo|image|material|materials|shot|still|stills|content|asset|assets|visual|media)(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|public[ \t]+relations[ \t]+(?:kit|pack|photo|image|material|materials|shot|still|content|asset)(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|publicity[ \t]+(?:kit|pack|shot|still|stills|material|materials)(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|(?:marketing|brand|sales|commercial|promotional|campaign)[ \t]+collateral(?:[ \t]+${CUE_MEDIA_NOUN})?(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|(?:this[ \t]+is[ \t]+)?not[ \t]+(?:(?:our|my|the[ \t]+brand)(?:[ \t]+own)?[ \t]+${CUE_MEDIA_NOUN}|(?:the[ \t]+|a[ \t]+|an[ \t]+)?(?:actual|real)(?:[ \t]+[a-z][a-z0-9]*){0,3}|representative|typical)(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|(?:no|without|missing)[ \t]+(?:credit|attribution)(?:[ \t]+(?:given|provided|available|listed|named|supplied|shown))?(?:[ \t]+${CUE_MEDIA_NOUN})?(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|(?:credit|attribution)[ \t]+(?:none|missing|withheld|unknown|unavailable|not[ \t]+(?:given|provided|available|named|disclosed|stated|credited|shown))(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|uncredited(?:[ \t]+${CUE_MEDIA_NOUN})?(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|(?:unnamed|anonymous|unattributed|unknown)[ \t]+(?:photographer|videographer|source|credit|origin|contributor|supplier|vendor|partner|owner|holder|rights)(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|unnamed[ \t]+(?:creator|artist|provider|generator|model|tool|platform|software|app|engine)(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|(?:photographer|videographer|creator|artist|source|credit|origin|contributor)[ \t]+(?:unnamed|anonymous|unattributed|unknown|withheld|not[ \t]+(?:named|disclosed|stated|credited))(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|(?:photo|image|picture|media|visual|artwork|content)[ \t]+by[ \t]+(?:an[ \t]+|the[ \t]+|a[ \t]+)?(?:unnamed|anonymous|unattributed|unknown)(?:[ \t]+(?:photographer|creator|artist|contributor))?(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|illustrative[ \t]+(?:purposes[ \t]+only|only)(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|for[ \t]+illustration(?:[ \t]+(?:only|purposes))?(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|illustration[ \t]+only(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|for[ \t]+reference(?:[ \t]+only)?(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|reference[ \t]+(?:only|purposes[ \t]+only)(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|[a-z][a-z0-9 ._:;|/()\[\]-]{0,40}?(?:[ \t]*[^a-z0-9 \t\n]+[ \t]*|[ \t]+(?:courtesy[ \t]+(?:of|from)|via|from|thanks[ \t]+to)[ \t]+)(?:partner|community|external|publicity|collateral|illustrative|placeholder|reference|anonymous|unnamed|unattributed|courtesy|pr[ \t]+kit|press[ \t]+kit|third[ \t]+party|no[ \t]+credit)(?:[ \t]*[)\]}»]+|[ \t]*[^a-z0-9 \t]+[ \t]*.+|[ \t]+.+)?|(?:partner|publicity|community|collateral|external|anonymous|unnamed|unattributed|unknown|illustrative|placeholder|reference|courtesy|guest|supplier|vendor|press|media|web|internet|online|temporary|temp|interim|handout|illustration|supplied|provided|reposted|reshared|marketing|commercial|promotional|campaign|sales|generic|representative|example|demo|mockup|conceptual|concept|typical)(?:image|images|photo|photos|photograph|photographs|picture|pictures|visual|visuals|media|artwork|content|imagery|photography|footage|video|clip|reel|asset|assets|material|materials|shot|still|kit|pack|collateral|partner|contributor|photographer|source|credit|handout|member|venue|developer|guest|placeholder|illustration|attribution|repost)[a-z0-9]*|illustrations?[a-z0-9]*|noattribution[a-z0-9]*|notactual[a-z0-9]*|brand(?:collateral|partner)[a-z0-9]*|pr(?:kit|pack|photo|image|material|shot|still|content|asset)[a-z0-9]*|nocredit[a-z0-9]*|notour(?:photo|image|media|visual|content)[a-z0-9]*|thanksto[a-z0-9]+|courtesyof[a-z0-9]+|(?:(?:press|pr|media|publicity|marketing)[ \t]+)?handouts?(?:[ \t]+${CUE_MEDIA_NOUN})?(?!(?:[^a-z0-9]+|[ \t]+(?:by|from|via|of)[ \t]+)(?:our|your|internal|in[ \t]+house|the[ \t]+team)(?:[^a-z0-9]|$))(?:[ \t]*[^a-z0-9 \t]+[ \t]*.+|[ \t]+(?:by|from|via|of|for)[ \t]+.+)?|illustrations?(?:[ \t]+${CUE_MEDIA_NOUN})?(?!(?:[^a-z0-9]+|[ \t]+(?:by|from|via|of)[ \t]+)(?:our|your|internal|in[ \t]+house|the[ \t]+team)(?:[^a-z0-9]|$))(?:[ \t]*[^a-z0-9 \t]+[ \t]*.+|[ \t]+(?:by|from|via|of|for)[ \t]+.+)?|(?:temporary|temp|interim|provisional)[ \t]+(?:placeholder(?:[ \t]+${CUE_MEDIA_NOUN})?|${CUE_MEDIA_NOUN})(?!(?:[^a-z0-9]+|[ \t]+(?:by|from|via|of)[ \t]+)(?:our|your|internal|in[ \t]+house|the[ \t]+team)(?:[^a-z0-9]|$))(?:[ \t]*[^a-z0-9 \t]+[ \t]*.+|[ \t]+(?:by|from|via|of|for)[ \t]+.+)?|members?[ \t]+of[ \t]+(?:the[ \t]+|our[ \t]+)?community(?:[ \t]+${CUE_MEDIA_NOUN})?(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|(?:from|via|found[ \t]+on)[ \t]+(?:the[ \t]+)?(?:web|internet|online)(?:[ \t]+${CUE_MEDIA_NOUN})?(?:[^a-z0-9 \t]+.+|[ \t]+.+)?|(?:(?:our|the|a|an|food|travel|property|hotel|listing)[ \t]+)?(?:suppliers?|manufacturers?|(?:tourism|tourist|visitor)[ \t]+boards?|booking[ \t]+(?:platforms?|sites?)|guests?|diners?|bloggers?|developers?|architects?|sellers?|portals?|delivery(?:[ \t]+(?:partners?|riders?|apps?))?|couriers?|clients?|customers?|visitors?|booking(?:\.com|[ \t]+com|com)|airbnb|tripadvisor|expedia)(?:'s)?(?:[ \t]+own)?(?:[ \t]+(?:listing|property|showroom|review))?(?:[ \t-]+(?:${CUE_MEDIA_NOUN}|renders?|visualisations?|listings?|selfies?)|[ \t]+(?:supplied|provided|submitted|shared|sent|contributed|reposted|reshared)[ \t-]+(?:${CUE_MEDIA_NOUN}|selfies?))(?!(?:[^a-z0-9]+|[ \t]+(?:by|from|via|of)[ \t]+)(?:our|your|internal|in[ \t]+house|the[ \t]+team)(?:[^a-z0-9]|$))(?:[ \t]*[^a-z0-9 \t]+[ \t]*.+|[ \t]+.+)?|(?:(?:(?:${CUE_MEDIA_NOUN}|selfies?)[ \t]+)?(?:supplied|provided|sourced|submitted|shared|sent|contributed)[ \t]+by|(?:${CUE_MEDIA_NOUN}|selfies?)[ \t]+(?:from|via|by|through|on)|(?:credit|credits|source|attribution|provenance|origin|image|photo|photograph|picture|media|visual|content|artwork|photography|imagery|selfie|listing|render)(?:[ \t]*[^a-z0-9 \t]+[ \t]*|[ \t]+(?:to|of|by|from|via|through)))[ \t]*(?:our[ \t]+|the[ \t]+|a[ \t]+|an[ \t]+)?(?:suppliers?|manufacturers?|(?:tourism|tourist|visitor)[ \t]+boards?|booking[ \t]+(?:platforms?|sites?)|guests?|diners?|bloggers?|developers?|architects?|sellers?|portals?|delivery(?:[ \t]+(?:partners?|riders?|apps?))?|couriers?|clients?|customers?|visitors?|booking(?:\.com|[ \t]+com|com)|airbnb|tripadvisor|expedia)(?:[ \t]*[^a-z0-9 \t]+[ \t]*.+|[ \t]+.+)?|(?:(?:our|the|a|an)[ \t]+)?(?:suppliers?|manufacturers?|(?:tourism|tourist|visitor)[ \t]+boards?|booking[ \t]+(?:platforms?|sites?)|guests?|diners?|bloggers?|developers?|architects?|sellers?|portals?|delivery(?!(?:[^a-z0-9]+|[ \t]+)(?:\d|free|from|in|within|available)(?:[^a-z0-9]|$))|couriers?|clients?|customers?|visitors?|booking(?:\.com|[ \t]+com|com)|airbnb|tripadvisor|expedia)(?:[ \t]*[^a-z0-9 \t]+[ \t]*.+)?|(?:supplier|manufacturer|tourismboard|touristboard|bookingplatform|guest|diner|blogger|developer|architect|seller|portal|delivery|client|customer|visitor|courier)(?:image|images|photo|photos|photograph|photographs|picture|pictures|visual|visuals|media|artwork|content|imagery|photography|footage|video|clip|reel|asset|assets|material|materials|shot|still|selfie|selfies|listing|render|supplied|provided|submitted)[a-z0-9]*|(?:tourismboard|touristboard|bookingplatform|clientselfie|guests?selfie|dinerselfie)[a-z0-9]*)`;
export const AI_CUE_DISCLOSURE = String.raw`(?:(?:made|created|generated|rendered|produced|crafted|designed|illustrated|built|developed|authored)[ \t]+(?:with|by|using|via|through|on|in)[ \t]+(?:a[ \t]+|an[ \t]+|the[ \t]+)?software(?:[ \t]+${CUE_MEDIA_NOUN})?(?:[^a-z0-9 \t]+.+|[ \t]+(?:by|via|from|with|using|in|for|of)[ \t]+.+)?|(?:(?:made|created|generated|rendered|produced|crafted|designed|illustrated|built|developed|authored|edited|enhanced)[ \t]+(?:with|by|using|via|through|on|in)[ \t]+(?:a[ \t]+|an[ \t]+|the[ \t]+)?|${CUE_MEDIA_NOUN}[ \t]+(?:made|created|generated|rendered|produced)[ \t]+(?:with|by|using|via|through)[ \t]+(?:a[ \t]+|an[ \t]+|the[ \t]+)?|(?:credit|source|attribution|provenance|origin|image|photo|photograph|picture|media|visual|content|artwork|photography|imagery|avatar|render|illustration|graphic|footage|video|clip|reel|model|tool|platform|software|generator|engine|provider)(?:[ \t]*[^a-z0-9 \t]+[ \t]*|[ \t]+(?:to|of|by|from|via)[ \t]+)|${CUE_MEDIA_NOUN}[ \t]+|[a-z][a-z0-9 ._:;|/()\[\]-]{0,40}?(?:[ \t]*[^a-z0-9 \t\n]+[ \t]*|[ \t]+(?:via|from|by|with|using)[ \t]+))?(?:neural[ \t]+(?:model|network|net|avatar|human)|software[ \t]+(?:avatar|human|model|person|character|influencer)|software[ \t]+(?:generated|made|created|rendered)|cgi(?:[ \t]+(?:image|photo|photograph|picture|visual|media|artwork|render|rendered|rendering|avatar|video|clip|reel|illustration|graphic|content|imagery|photography|still|shot|studio|artist|creator))?|generative(?:[ \t]+(?:image|photo|photograph|picture|visual|media|artwork|avatar|human|model|person|character|influencer|illustration|render|video|clip|reel|content|design|creative|art|imagery|photography|footage|graphic|fill|expand))?|generatively[ \t]+(?:created|generated|made|rendered)|virtually[ \t]+(?:created|generated|made|rendered)|virtual[ \t]+(?:avatar|human|model|person|character|influencer|presenter|spokesperson|host(?:ess)?|stylist|image|photo|photograph|picture|visual|media|artwork|render|video|clip|reel|illustration|graphic|content|imagery|photography|still|shot)|digital[ \t]+(?:human|avatar|person|character|influencer|model|presenter|spokesperson|host(?:ess)?|stylist)|digitally[ \t]+(?:human|avatar|person|character|influencer|simulated|rendered|generated)|synthetic[ \t]+(?:human|avatar|person|character|influencer|model)|rendered[ \t]+(?:avatar|human|person|character|influencer)|(?:ai|genai|gen[ \t]+ai)[ \t]+(?:avatar|human|model|person|character|influencer|image|photo|photograph|picture|visual|media|artwork|render|video|clip|reel|illustration|graphic|content|imagery|photography)|(?:foundation|large[ \t]+language|language|multimodal|diffusion)[ \t]+models?|model[ \t]+generated|computer[ \t]+generated[ \t]+imagery|(?:avatar|human|person|character|influencer|image|photo|visual|media|artwork|render|video)[ \t]+generated[ \t]+by[ \t]+software|generated[ \t]+by[ \t]+software)(?:[ \t]+${CUE_MEDIA_NOUN})?(?:[^a-z0-9 \t]+.+|[ \t]+(?:by|via|from|with|using|in|for)[ \t]+.+)?|(?:neuralmodel|neuralnetwork|neuralnet|softwareavatar|softwaregenerated|softwaremade|cgiimage|cgiphoto|cgirender|cgivisual|generativeimage|generativephoto|generativevisual|generativeavatar|virtualavatar|virtualhuman|virtualmodel|virtualperson|virtualimage|virtualphoto|virtualhost|digitalhost|virtualstylist|digitalstylist|digitallysimulated|simulatedimage|cgirender|digitalhuman|digitalavatar|digitalperson|digitalmodel|synthetichuman|syntheticavatar|neuralavatar|neuralhuman|generativelycreated)[a-z0-9]*|(?:presenter|spokesperson|host|stylist)(?:[^a-z0-9]+|[ \t]+is[ \t]+)(?:virtual|digital|simulated)(?:[ \t]+(?:image|photo|media|visual|video))?|(?:image|photo|media|visual)[ \t]+with[ \t]+generative[ \t]+(?:fill|expand)(?:[ \t]+(?:image|photo|media|visual))?|(?:virtual|digital)(?:presenter|spokesperson)[a-z0-9]*|foundationmodels?[a-z0-9]*|generative(?:fill|expand)[a-z0-9]*|(?:our|the|a|an)[ \t]+(?:virtual|digital)[ \t]+(?:hosts?|stylists?)(?:[^a-z0-9].*)?|digitally[ \t]+simulated(?:[^a-z0-9].*|[ \t]+.+)?|simulated[ \t]+(?:images?|photos?|visuals?|media|renders?)(?:[^a-z0-9].*)?|cgi[ \t]+renders?[ \t]+of[ \t]+.+)`;

export const LABEL_VERB = String.raw`(?:generated|created|made|rendered|produced|crafted|designed|illustrated|drawn|painted|composed|built|synthesised|synthesized|developed|authored|shot|photographed|captured|taken|filmed|recorded|edited|uploaded|shared|sent|received|saved|stored|scanned|written)`;
export const LABEL_PREP = String.raw`(?:with|by|using|via|through|on|in|from|to|at)`;
/* Acquisition/provenance synonym CLASS (QA 5a107cc B:
   Footage credit / Delivered / Licensed / Obtained /
   Acquired / Downloaded / Imported / Pulled / Stock
   source labelled Your photo over owner refs).
   Acquisition from a third party is stock provenance,
   never owner and never ai by itself: an AI-provider
   tail is ai, a person/legit-tool/storage tail is
   relief, any other tail (unknown brand, stock
   library, social platform) is stock. Zero refs is
   none. Single source: SQL generator parses these
   patterns and emits the same class in 0081.
   OLD PATH DISABLED: provision/capture verbs only,
   acquisition synonyms derived nothing.
   QA 7178401 B acquisition leaks: procured /
   rights-managed / royalty-free / archive+library
   footage/picture/image/stock/media library /
   editorial / syndicated / distributed / reproduced /
   borrowed labelled Your photo over owner refs, and
   Procured from GenAI never ai. The explicit subset
   below is third-party provenance by construction:
   stock whoever the tail names (person included),
   ai on an AI tail, relief only for an in-house /
   legit-storage tail on a verb shape or a sentence
   tail. Single source: SQL generator parses the
   explicit patterns too and emits them in 0082.
   QA 76d812c B acquisition 3/37: purchased/bought/
   rented/leased/loan/on-loan/archival/library-reversed
   (footage library)/rights-cleared/editorial-use/
   agency/third-party/wire/syndicated+borrowed clip/
   reel/glued (PurchasedImage, BorrowedFromVelmora)/
   em-dash verb tail (Purchased \u2014 Velmora) labelled
   Your photo or ai, surface parity broken. Same
   explicit class, every media noun incl clip/reel/
   photograph, separator is not semantics. SQL
   generator parses these + ACQUISITION_GLUED and
   emits them in 0083; 0066-0082 byte-identical. */
export const ACQUISITION_EXPLICIT_VERB = String.raw`(?:purchased|bought|rented|leased|loaned|procured|syndicated|distributed|reproduced|borrowed|hired|commissioned|engaged|booked|contracted|subcontracted|outsourced|contributed|submitted|donated|gifted)`;
export const ACQUISITION_EXPLICIT_HEAD = String.raw`(?:(?:stock|licensed|licenced)[-_. ](?:library|stock)(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|stock[-_. ](?:photo|image|photograph|picture|footage|media|visual|content|artwork|clip|reel|video)(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|commercial[-_. ]use(?:[ \t]+only)?(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:for[ \t]+)?commercial[-_. ]use(?:[ \t]+only)?|rights[-_. ]managed(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|rights[-_. ]cleared(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|royalty[-_. ]free(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:archive|archival|library)(?:[ \t]+(?:media[ \t]+library|footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|media[ \t]+library(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:footage|images?|photos?|photographs?|pictures?|media|videos?|clips?|reels?|content|visuals?|stock)[-_. ](?:library|archive|bank)|(?:for[ \t]+)?editorial(?:[-_. ]use(?:[ \t]+only)?)?(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:(?:photo|picture|image|media|press|news)[ \t]+)?agency(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:hired|commissioned|engaged|booked|freelance|contract)[-_. ](?:photographer|videographer|creator|designer|studio|agency|team)(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|third[-_. ]party(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:(?:press|news)[-_. ])?wire(?:[-_. ](?:(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|photography)|service))?|(?:on[ \t]+)?loan(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:purchased|bought|rented|leased|loaned|procured|syndicated|distributed|reproduced|borrowed|hired|commissioned|engaged|booked|contracted|subcontracted|outsourced|contributed|submitted|donated|gifted|obtained|acquired|sourced|supplied|provided|furnished|delivered|downloaded|imported|archived)[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer)|(?:licensed|licenced)[-_. ](?:imagery|photography)|(?:bank|archive)[-_. ](?:stock|picture|image|photo|photograph|media|visual|content|footage)|(?:freelance|contract)[-_. ](?:image|photo|photograph|picture|media|visual|content|artwork|footage|imagery|photography|work|shoot)|(?:creative[-_. ]commons|public[-_. ]domain|royalty[-_. ]bearing|rights[-_. ](?:holder|owner|reserved)|all[-_. ]rights[-_. ]reserved|usage[-_. ](?:rights|licence|license)|(?:image|photo|photograph|picture|media|visual)[-_. ]rights|cleared[-_. ]for[-_. ](?:commercial[-_. ]use|editorial[-_. ]use|use)|cc[-_. ]by(?:[-_. ](?:sa|nc|nd))?|sub[-_. ]?licensed|sublicensed|archived|freelancer|contracted|subcontracted|outsourced|contributed|submitted|donated|gifted)(?:[-_. ](?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:independent|external|outside|contracted|freelancer)[-_. ](?:photographer|videographer|creator|designer|studio|agency|team)(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:agency|freelance|freelancer|contract|contracted)[-_. ]supplied(?:[-_. ](?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:via|through)[ \t]+(?:an[ \t]+|a[ \t]+|the[ \t]+)?(?:agency|freelancer|third[-_. ]party)|(?:licensed|licenced|procured|supplied|provided|commissioned)[ \t]+(?:for[ \t]+(?:commercial|editorial)[ \t]+use|under[ \t]+(?:licence|license|creative[-_. ]commons))|©(?:[ \t]*\d{4})?|(?:image|photo|photograph|picture|media|visual|content|artwork|footage|imagery)[-_. ](?:procurement|licensing|sourcing|provision|commission)|cleared[-_. ]rights(?:[-_. ](?:image|photo|photograph|picture|media|visual|content|artwork|footage|imagery))?)`;
export const ACQUISITION_VERB = String.raw`(?:delivered|licensed|licenced|obtained|acquired|downloaded|imported|pulled|retrieved|fetched|gathered|collected|transferred|copied|purchased|bought|rented|leased|loaned|procured|syndicated|distributed|reproduced|borrowed|hired|commissioned|sourced|supplied|provided|furnished|engaged|booked|contracted|subcontracted|outsourced|contributed|submitted|donated|gifted|reprinted|republished|handed[- \t]+over|handed[- \t]+to[ \t]+us|passed[- \t]+on|made[- \t]+available|given|granted|released|issued)`;
export const ACQUISITION_HEAD = String.raw`(?:(?:stock|licensed|licenced)[-_. ](?:library|stock)(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|stock[-_. ](?:photo|image|photograph|picture|footage|media|visual|content|artwork|clip|reel|video)(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|commercial[-_. ]use(?:[ \t]+only)?(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:for[ \t]+)?commercial[-_. ]use(?:[ \t]+only)?|(?:stock|sample|licensed|licenced|footage)[ \t]+(?:credit|credits|source|attribution|courtesy|provider|licence|license)(?:[ \t]+(?:line|text|note))?|(?:licensed|licenced|stock|sample)[-_. ](?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|photography)|rights[-_. ]managed(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|rights[-_. ]cleared(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|royalty[-_. ]free(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:archive|archival|library)(?:[ \t]+(?:media[ \t]+library|footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|media[ \t]+library(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:footage|images?|photos?|photographs?|pictures?|media|videos?|clips?|reels?|content|visuals?|stock)[-_. ](?:library|archive|bank)|(?:for[ \t]+)?editorial(?:[-_. ]use(?:[ \t]+only)?)?(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:(?:photo|picture|image|media|press|news)[ \t]+)?agency(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:hired|commissioned|engaged|booked|freelance|contract)[-_. ](?:photographer|videographer|creator|designer|studio|agency|team)(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|third[-_. ]party(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:(?:press|news)[-_. ])?wire(?:[-_. ](?:(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|photography)|service))?|(?:on[ \t]+)?loan(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:purchased|bought|rented|leased|loaned|procured|syndicated|distributed|reproduced|borrowed|hired|commissioned|engaged|booked|contracted|subcontracted|outsourced|contributed|submitted|donated|gifted|obtained|acquired|sourced|supplied|provided|furnished|delivered|downloaded|imported|archived)[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer)|(?:sourced|supplied|provided|furnished|given|granted|released|issued|handed[- \t]+over|made[- \t]+available)[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer)|(?:(?:image|images|photo|photos|photograph|photographs|picture|pictures|media|visual|visuals|artwork|content|imagery|photography|footage|video|clip|reel)[-_. ])?courtesy(?:[-_. ](?:image|photo|photograph|picture|media|visual|content|artwork|footage))?|footage|(?:licensed|licenced)[-_. ](?:imagery|photography)|(?:bank|archive)[-_. ](?:stock|picture|image|photo|photograph|media|visual|content|footage)|(?:freelance|contract)[-_. ](?:image|photo|photograph|picture|media|visual|content|artwork|footage|imagery|photography|work|shoot)|(?:licence|license|permission|copyright)(?:[-_. ](?:image|photo|photograph|picture|media|visual|content|artwork|footage|credit|source|line))?|(?:image|photo|photograph|picture|media|visual|content|artwork|footage)[-_. ](?:licence|license|permission|copyright)|(?:used|reproduced|reprinted|republished)[ \t]+(?:with|under|by)[ \t]+(?:permission|licence|license)|under[-_. ](?:licence|license)|permission[ \t]+granted|©|(?:creative[-_. ]commons|public[-_. ]domain|royalty[-_. ]bearing|rights[-_. ](?:holder|owner|reserved)|all[-_. ]rights[-_. ]reserved|usage[-_. ](?:rights|licence|license)|(?:image|photo|photograph|picture|media|visual)[-_. ]rights|cleared[-_. ]for[-_. ](?:commercial[-_. ]use|editorial[-_. ]use|use)|cc[-_. ]by(?:[-_. ](?:sa|nc|nd))?|sub[-_. ]?licensed|sublicensed|archived|freelancer|contracted|subcontracted|outsourced|contributed|submitted|donated|gifted)(?:[-_. ](?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:independent|external|outside|contracted|freelancer)[-_. ](?:photographer|videographer|creator|designer|studio|agency|team)(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:agency|freelance|freelancer|contract|contracted)[-_. ]supplied(?:[-_. ](?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|work|shoot|photography|photographer|videographer|creator|designer))?|(?:via|through)[ \t]+(?:an[ \t]+|a[ \t]+|the[ \t]+)?(?:agency|freelancer|third[-_. ]party)|(?:licensed|licenced|procured|supplied|provided|commissioned)[ \t]+(?:for[ \t]+(?:commercial|editorial)[ \t]+use|under[ \t]+(?:licence|license|creative[-_. ]commons))|©(?:[ \t]*\d{4})?|(?:procurement|licensing|licensor|licensee|supplier|contributor|submission|syndication|distribution|commission|sourcing|provision|delivery|acknowledgements?|acknowledgments?)(?:[-_. ](?:image|photo|photograph|picture|media|visual|content|artwork|footage|imagery|photography|credit|source|line))?|(?:image|photo|photograph|picture|media|visual|content|artwork|footage|imagery)[-_. ](?:procurement|licensing|sourcing|provision|commission)|cleared[-_. ]rights(?:[-_. ](?:image|photo|photograph|picture|media|visual|content|artwork|footage|imagery))?)`;
export const ACQUISITION_GLUED = String.raw`(?:purchased|bought|rented|leased|loaned|borrowed|procured|procurement|syndicated|syndication|distributed|distribution|reproduced|licensed|licensor|licensee|editorial|archival|archived|archive|library|agency|wire|loan|hired|commissioned|commission|engaged|booked|freelance|freelancer|contract|contracted|subcontracted|outsourced|contributed|contributor|submitted|submission|donated|gifted|supplier|sourcing|provision|delivery|acknowledgement|acknowledgment|sourced|supplied|provided|courtesy|licence|license|permission|copyright|given|granted|released|issued)(?:image|images|photo|photos|photograph|photographs|picture|pictures|footage|media|visual|visuals|content|artwork|clip|clips|reel|reels|video|videos|imagery|photography|service|from|by|via)[a-z0-9]*|(?:rights(?:managed|cleared|holder|owner|reserved)|royaltyfree|royaltybearing|thirdparty|commercialuse|stocklibrary|licensedstock|creativecommons|publicdomain|usagerights|stock|sample)(?:image|images|photo|photos|photograph|picture|pictures|footage|media|visual|visuals|content|artwork|clip|clips|reel|reels|video|videos|from|by|via)[a-z0-9]*|(?:footage|image|photo|picture|media|video|clip|reel|stock)(?:library|archive|bank)[a-z0-9]*`;
/* GenAI disclosure head single source (QA 76d812c B
   tail 5/20): text-to-image model/prompt, diffusion
   model, synthetic photograph, txt2img/img2img and
   underscore compounds (text_to_image, gen_ai_image)
   are ai disclosure bare, labelled, as an acquisition
   or stock tail, and in structured fields -- never
   owner/stock. Separator (hyphen/underscore/space/
   glued digit) is not semantics. SQL generator parses
   this pattern and emits it in 0083. */
export const AI_DISCLOSURE_HEAD = String.raw`(?:(?:virtual|digital)[-_. —–]+(?:presenter|spokesperson|host|stylist)|foundation[-_. —–]+models?|generative[-_. —–]+(?:fill|expand|model)|neural[-_. —–]+(?:network|net)(?:[-_. —–]+(?:image|images|photo|photos|photograph|photographs|visual|visuals|media|artwork|art|illustration|render|picture|pictures|graphic|avatar|video|clip|reel|photography|imagery|design|creative|content|post|footage|asset|generated|model))?|(?:text|prompt|image|txt|img)[-_. —–]*(?:to|2)[-_. —–]*(?:image|video|img|vid)(?:[-_. —–]+(?:model|tool|platform|app|generator|prompt|generated|image|photo|photograph|video))?|txt2img|img2img|diffusion(?:[-_. —–]+(?:model|image|photo|photograph|art|media|generated|generator))?|synthetic[-_. —–]+(?:photograph|photographs|photo|photos|image|images|media|artwork|visual|visuals|picture|pictures|video|clip|reel|imagery|photography)|prompt[-_. —–]+(?:generated|based|driven|visual|image|photo|photograph|art|media|artwork|illustration|picture|graphic|avatar|video|clip|reel|imagery|photography)(?:[-_. —–]+(?:image|photo|photograph|art|media|visual|artwork))?|model[-_. —–]+(?:generated|rendered|created|made)(?:[-_. —–]+(?:image|photo|photograph|art|media|visual|artwork|illustration|picture|graphic|avatar|video|clip|reel|imagery|photography))?|unknown[-_. —–]+provider(?:[-_. —–]+(?:image|photo|photograph|art|media|visual|artwork|illustration|picture|graphic|avatar|video|clip|reel))?|(?:algorithmic|computational|procedural|parametric|latent|transformer|gan|virtual|artificial|automated|computed|calculated|fabricated|simulated|invented|imagined|dreamed|hallucinated|synthesised|synthesized)[-_. —–]+(?:image|images|photo|photos|photograph|photographs|visual|visuals|artwork|media|art|illustration|render|picture|pictures|graphic|avatar|video|clip|reel|photography|imagery|design|creative|content|post|footage)|(?:prompt|machine|computer|digitally|algorithmically|synthetically|neurally)[-_. —–]+(?:crafted|created|made|rendered|generated|designed|produced|illustrated)(?:[-_. —–]+(?:image|photo|photograph|art|media|visual|artwork|illustration|picture|graphic|avatar|video|clip|reel|imagery|photography))?|(?:unknown|anonymous|unattributed)[-_. —–]+(?:provider|creator|artist|generator|model|tool|platform|software|app|engine|image|images|photo|photos|photograph|photographs|visual|visuals|artwork|media|art|illustration|render|picture|pictures|graphic|avatar|video|clip|reel|photography|imagery|design|creative|content|post|footage)(?:[-_. —–]+(?:image|photo|photograph|art|media|visual|artwork|illustration|picture|graphic|avatar|video|clip|reel))?|(?:provider|creator|artist|generator)[-_. —–]+unknown|no[-_. —–]+credit[-_. —–]+(?:image|photo|photograph|visual|artwork|media|picture|graphic|avatar|video|clip|reel|imagery|photography)|(?:generated|rendered)[-_. —–]+(?:visual|visuals|image|images|photo|photos|photograph|photographs|artwork|media|illustration|picture|pictures|graphic|avatar|video|clip|reel|imagery|photography)|(?:generated|created|made|rendered|produced|crafted)[-_. —–]+(?:from|with|using|by)[-_. —–]+(?:a[-_. —–]+)?(?:prompt|model)|(?:ai|a\.i\.|a[-_. —–]+i|gen[-_. —–]*ai|generative ai|generative|artificial[-_. —–]+intelligence|neural(?:[-_. —–]+(?:generated|created|made|rendered))?|synthetic|machine[-_. —–]+(?:made|generated|created|rendered)|computer[-_. —–]+(?:made|generated|created|rendered)|digitally[-_. —–]+generated|ai[-_. —–]+generated|genai[-_. —–]+generated)[-_. —–]*(?:image|images|photo|photos|photograph|photographs|visual|visuals|artwork|media|art|illustration|render|picture|pictures|graphic|avatar|video|clip|reel|photography|imagery|design|creative|content|social(?:[-_. —–]+(?:image|images|media|post|posts|content|visual|visuals))?|post|footage|asset))`;
const AI_DISCLOSURE_HEAD_RE = new RegExp(
  String.raw`^${AI_DISCLOSURE_HEAD}$`, "i");
export function isGenAiDisclosureTail(
  value: string | undefined): boolean {
  if (!value?.trim()) return false;
  const tail = value.trim()
    .replace(/^[\s(\["'\u201c\u201d\u2018\u2019\[{\u00ab]+/, "")
    .replace(/["'\u201c\u201d\u2018\u2019)\]}\u00bb.!]+$/, "").trim();
  if (AI_DISCLOSURE_HEAD_RE.test(tail)) return true;
  const canonical = canonicalOf(tail);
  return /^(?:txt2img|img2img|texttoimage|texttovideo|prompttoimage|imagetoimage|diffusion(?:model|image|photo|photograph)?|syntheticphotographs?|promptgenerated|promptbased(?:image|photo|photograph|art|media|visual|artwork)?|promptdriven(?:image|photo)?|genaiimage|genaiphoto|genaivisual|aivisual|syntheticvisual|neuralvisual|neuralnetwork(?:image|photo|visual|artwork|media|imagery|photography|generated|model)?|neuralnet|promptvisual|promptimage|virtualpresenter|digitalpresenter|virtualspokesperson|digitalspokesperson|foundationmodel|generativefill|generativeexpand|generativemodel|virtualhost|digitalhost|virtualstylist|digitalstylist|digitallysimulated|simulatedimage|simulatedphoto|cgirender|cgirendered|modelgenerated|modelrendered|modelcreated|renderedvisual|generatedvisual|unknownprovider|texttoimagemodel|texttoimageprompt|(?:unknown|anonymous|unattributed)(?:provider|creator|artist|generator|model|tool|platform|software|app|engine|image|photo|visual|artwork|media|imagery|photography)|(?:algorithmic|computational|procedural|parametric|latent|transformer|gan|virtual|artificial|automated|computed|calculated|fabricated|simulated|invented|imagined|dreamed|hallucinated|synthesised|synthesized)(?:image|photo|visual|artwork|media|imagery|photography|picture|graphic|avatar|video)|(?:prompt|machine|computer|digitally)(?:crafted|created|made|rendered|generated))$/
    .test(canonical);
}
/* Sentence-clause tail (loop18 integration residual):
   an acquisition/stock head governing a sentence is
   not a label, whoever the head names -- "Stock
   photo · credits go to the photographer", "Licensed
   stock · Jane Doe is our photographer", "Footage
   credit · this footage shows the harbour" derive no
   attribution, strip nothing and relieve over owner
   refs, exactly as the legacy stock-label sentence
   rule (isAttributionTail) already required. The
   explicit-stock-head shortcut in Slice B bypassed
   that rule, so the sentence tail became the
   attribution. Clause shape, not a phrase list: a
   sentence opener (auxiliary/negation/pronoun/
   article/credit-verb), a finite clause verb after a
   name, a shot/took-this clause, or all-rights-
   reserved. Name/provider/library tails ("Jane Doe",
   "Photo by Jane Doe", "Velmora", "Unsplash") carry
   no clause verb and stay stock/ai as before.
   Loop24 integration: a media-noun + caption/copy tail
   ("Owner photo caption.") is caption prose describing
   the post, not an attribution name — the default-deny
   head (owner) governing it must not mint stock
   attribution "photo caption" or strip the sentence.
   Single source: SQL generator parses this pattern
   and guards the 0081 acquisition/labelled tails. */
export const ACQUISITION_SENTENCE_TAIL = String.raw`(?:(?:is|are|was|were|be|been|being|never|not|no|credits?|goes|go|belongs?|handles|manages|runs|offers|provides|we|you|they|it|this|that|these|those|our|your|the|a|an|shows?|showing|features?|featuring|used|using|thank|thanks)\b|[^ \t\n]+(?:[ \t]+[^ \t\n]+)*?[ \t]+(?:is|are|was|were|has|have|had|will|would|does|goes|belongs|shows|features|never|not|handles|manages|runs|offers|provides|specialises|specializes)\b|(?:[^ \t\n]+[ \t]+)*?(?:shot|took|captured|filmed|recorded)[ \t]+(?:this|that)\b|all[ \t]+rights[ \t]+reserved\b|(?:photo|image|picture|media|visual|artwork|content|post|reel|video|footage|imagery)[ \t]+(?:caption|copy|text|description)\b)`;
const ACQUISITION_SENTENCE_TAIL_RE = new RegExp(
  String.raw`^(?:${ACQUISITION_SENTENCE_TAIL})`, "i");
const LABEL_PREFIX_STRIP = new RegExp(
  String.raw`^(?:${ACQUISITION_VERB}[ \t]+(?:(?:with|by)[ \t]+permission[ \t]+(?:of|from)|by|from|via|through)[ \t]+|${LABEL_MEDIA_HEAD}[ \t]+${ACQUISITION_VERB}[ \t]+(?:(?:with|by)[ \t]+permission[ \t]+(?:of|from)|by|from|via|through)[ \t]+|${ACQUISITION_HEAD}(?:${LABEL_SEPARATOR}|[ \t]+(?:to|of|by|from|via)[ \t]+|[ \t]+)|${LABEL_VERB}[ \t]+${LABEL_PREP}[ \t]+|${LABEL_MEDIA_HEAD}[ \t]+${LABEL_VERB}[ \t]+${LABEL_PREP}[ \t]+|${LABEL_CREDIT_HEAD}(?:${LABEL_SEPARATOR}|[ \t]+(?:to|of|by|from|via)[ \t]+|[ \t]+)|${LABEL_MEDIA_HEAD}(?:[ \t]+(?:by|via|from|with)[ \t]+|${LABEL_SEPARATOR})|via[ \t]+|from[ \t]+|by[ \t]+)`,
  "iu");
/* Legit vendor/model tail class (QA bb66961 B legit
   over-block: Leica SL3 / Fujifilm GFX / GoPro Hero /
   Nikon Zf / Sony Alpha / DJI / Panasonic / Ricoh /
   Sigma / Olympus / pCloud / Synology resolved ai/
   stock): a legit registry/vendor/storage base plus
   a model/storage tail -- digit code (SL3, GFX100,
   HERO11, OM-1), series acronym/word (GFX, GR, fp,
   Zf, Hero, Alpha, Lumix, Mavic), roman numeral,
   focal length, storage word (Drive/Photos/NAS) --
   is the same legit provider. An unknown base
   (Velmora 2.0) or a Title-case non-model tail
   (Canon Velmora) never relieves. SQL generator
   emits the same tail class (lowercased shape). */
export const LEGIT_MODEL_TAIL_WORDS = [
  "hero", "alpha", "lumix", "mavic", "mini", "pocket",
  "osmo", "action", "black", "pro", "max", "plus",
  "ultra", "edition", "classic", "express", "studio",
  "elements", "drive", "photos", "photo", "nas",
  "cloud", "storage", "backup", "sync", "eos", "gfx",
  "gr", "om", "fp", "xf", "zf", "ii", "iii", "iv",
  "v", "x", "z", "a", "s", "r", "m", "q", "g", "f",
  "lens", "prime", "zoom", "mm", "mirrorless", "dslr",
  "compact", "camera", "one", "air", "spark", "avata",
  "inspire", "phantom", "ronin", "mic", "light",
  /* QA 5a107cc B camera/storage model tails: Mark II
     (Canon EOS R6 Mark II), fp L single-letter suffix
     (Sigma fp L), storage product lines (WD My
     Passport, SanDisk Extreme, Kingston DataTraveler,
     Seagate Expansion/Backup Plus). */
  "mark", "my", "passport", "extreme", "professional",
  "datatraveler", "expansion", "touch", "basic",
  "portable", "elite", "easystore", "book", "card",
  "memory", "microsd", "cfexpress", "gold", "silver",
  "platinum", "titanium", "rugged", "armor",
  "ironwolf", "barracuda", "firecuda", "skyhawk",
  "exos", "mycloud", "home", "duo", "mirror",
  "powershot", "eosr", "rf", "ef", "l",
  /* QA 7178401 B storage product-line tails: Samsung
     T7 Shield, ProGrade Digital, Toshiba Canvio. */
  "shield", "canvio", "digital", "basics", "flex",
  /* QA 76d812c B storage product-line tails. */
  "iridium", "advance", "ssd", "nvme", "cobalt",
  /* QA 61f4f08 B legit storage: Kingston Canvas
     Select (SD card line) resolved ai/stock. */
  "canvas", "select", "jumpdrive", "tough",
  "cobalt", "elements", "extremepro",
] as const;
const LEGIT_MODEL_TAIL = new Set<string>(
  LEGIT_MODEL_TAIL_WORDS);
function isModelTailToken(token: string): boolean {
  const bare = token.replace(/^[([{"'“”‘’]+|[)\]}"'“”‘’.,]+$/g, "");
  if (!bare) return false;
  if (/\d/.test(bare)) return true;
  if (/^[A-Z]{2,5}$/.test(bare)) return true;
  if (/^[A-Z][a-z]$/.test(bare)) return true;
  // Single-letter model suffix (Sigma fp L, Canon RF L).
  if (/^[A-Za-z]$/.test(bare)) return true;
  if (/^[a-z]{2}$/.test(bare)) return true;
  if (/^(?:i{2,3}|iv|v|vi{1,3}|ix|x)[a-z]?$/i.test(bare)
    && bare.length >= 2) return true;
  return LEGIT_MODEL_TAIL.has(bare.toLowerCase());
}
export function isLegitProviderValue(
  value: string | undefined): boolean {
  if (!value?.trim() || hasExplicitAiContext(value))
    return false;
  // Acquisition stock/ai shape is provenance, never
  // legit relief ("Licensed from Unsplash" is stock,
  // "Downloaded from Midjourney" is ai); a relief
  // tail falls through to the strip + tail check.
  const acquisition = acquisitionLabelClass(value);
  if (acquisition && acquisition.kind !== "relief")
    return false;
  const trimmed = value.trim()
    .replace(/^[\s(\["'“”‘’\[{«]+/, "")
    .replace(/["'“”‘’)\]}»]+$/, "")
    .replace(LABEL_PREFIX_STRIP, "")
    .replace(/[\s(\["'“”‘’\[{«]+$/, "")
    .replace(/\s+(?:image|photo|video|edit|clip|reel|avatar|media|artwork|visual|picture|graphic|animation)$/i, "")
    .trim();
  /* Registry GenAI provider wins over legit base +
     model tail (Adobe Express is ai, not Adobe +
     Express relief; Photo Room likewise). */
  if (AI_PROVIDER_CANONICAL.has(canonicalOf(trimmed)))
    return false;
  if (NON_AI_PROVIDER_CANONICAL.has(canonicalOf(trimmed))
    || LEGIT_PROVIDER_LABEL.test(trimmed)) return true;
  /* Legit version/model tail (QA 6dfffc7 B; QA
     bb66961 B camera models): a legit registry/
     class/vendor/storage base (1-3 word prefix)
     plus an all-model tail (SL3/GFX/Zf/Hero/Alpha/
     Mavic 3/GR III/fp/Drive/Photos/NAS) is the same
     legit provider; only a legit base relieves, so
     Velmora 2.0 / Canon Velmora stay unknown-
     provider ai. Explicit AI context already
     returned false; registry GenAI exact above. */
  {
    const words = trimmed.split(/\s+/).filter(Boolean);
    for (let n = Math.min(3, words.length - 1); n >= 1; n--) {
      const base = words.slice(0, n).join(" ");
      const tail = words.slice(n);
      // A stock/sample label is not a legit vendor base:
      // "Licensed stock · Imagen4Ultra" is AI disclosure,
      // never legit relief over a digit/caps model tail.
      if (["stock", "sample", "licensedstock", "sampleimagery",
        "stockphoto", "manual", "uploaded", "owner", "brand",
        "website", "template", "none"]
        .includes(canonicalOf(base))) continue;
      if (base.split(/\s+/).some((w) => !/[\p{L}\p{N}]/u.test(w)))
        continue;
      if (tail.some((w) => AI_PROVIDER_CANONICAL
        .has(canonicalOf(w)))) continue;
      if (!tail.every(isModelTailToken)) continue;
      if (AI_PROVIDER_CANONICAL.has(canonicalOf(trimmed)))
        return false;
      if (NON_AI_PROVIDER_CANONICAL.has(canonicalOf(base))
        || LEGIT_PROVIDER_LABEL.test(base)
        || (LEGIT_CLASS_LABEL.test(base)
          && !base.toLowerCase().split(/[^a-z0-9]+/)
            .some((token) => AI_PROVIDER_CANONICAL.has(token))))
        return true;
    }
  }
  /* Legit class shape: unknown photo-editor / audio /
     screen-recorder / storage tool by class words. A
     registry GenAI provider governing the class words
     ("CapCut Video Editor") is still ai. */
  if (LEGIT_CLASS_LABEL.test(trimmed)
    && !trimmed.toLowerCase().split(/[^a-z0-9]+/)
      .some((token) => AI_PROVIDER_CANONICAL.has(token)))
    return true;
  /* In-house/internal/owner/brand media is legit
     provenance (loop24 relief parity). */
  if (/^(?:love|care|passion|pride|joy|heart|hands|hand|home)$/i
      .test(trimmed)) return true;
  if (/^(?:in[- ]house|internal|owner|brand|our|own)(?:[- ](?:image|images|photo|photos|photograph|photographs|picture|pictures|visual|visuals|media|artwork|video|clip|reel|imagery|photography|content|team|staff|studio|agency))?$/i
      .test(trimmed)) return true;
  /* Generic in-house / organisation credit is legit
     provenance, not an unknown provider. */
  if (/^(?:our|the|in[- ]house|internal)\s+(?:team|staff|photographer|videographer|designer|owner|brand|studio|agency)$/i
    .test(trimmed)) return true;
  if (/^(?:[\p{L}][\p{L}\p{N}.-]*\s+){0,3}(?:authority|council|board|ministry|association|foundation|university|museum|tourism)$/iu
    .test(trimmed)) return true;
  /* Person credit is legit provenance, never ai/stock
     (QA bb66961 B Elena Petrova): bare or labelled
     person name (lexicon or surname morphology). */
  if (isPersonCreditName(trimmed)) return true;
  return false;
}
const PROVIDER_SUFFIX_RE =
  /(?:ai|app|labs?|studio|ify|ly|io|video|photo|image|edit|magic|dream|art|gen|bot|cut|clip|reel|avatar|voice|music|audio|design|creator|generator|diffusion|hub|works|systems|solutions|technologies)$/i;
export const BARE_LABEL_COMMON = new Set((
  "valletta sliema mosta attard birkirkara gzira msida "
  + "malta gozo mdina rabat marsaxlokk mellieha bugibba "
  + "qawra paceville st julians pauls bay pembroke swieqi "
  + "naxxar balzan lija iklin zebbug qormi zabbar fgura "
  + "paola tarxien marsaskala birzebbugia zurrieq safi "
  + "kirkop luqa gudja ghaxaq marsa pieta floriana "
  + "hamrun santa venera san gwann kappara tal ibrag "
  + "monday tuesday wednesday thursday friday saturday "
  + "sunday january february march april may june july "
  + "august september october november december today "
  + "tomorrow tonight morning evening afternoon breakfast "
  + "brunch lunch dinner dessert coffee tea wine beer "
  + "menu menus special specials welcome hello thanks "
  + "thank you book booking bookings reserve reservations "
  + "open closed hours contact location directions gallery "
  + "photos photo image images video videos reel reels "
  + "story stories post posts caption copy draft home about "
  + "your our my brand owner stock sample licensed "
  + "services service treatments treatment classes class "
  + "rooms room suites suite spa gym salon clinic hotel "
  + "restaurant cafe bar bakery studio agency practice "
  + "jane john mary maria anna sarah emma olivia sophia "
  + "lucia carmen rosa joseph david michael james robert "
  + "paul mark luke peter andrew thomas george frank "
  + "charles henry jack leo max sam ben tom tim kim amy "
  + "sue ann eve ida mia zoe ava ella lily ruby grace "
  + "faith hope joy rose violet daisy poppy holly ivy "
  + "fern opal pearl amber crystal diamond doe smith "
  + "brown taylor wilson davies evans thomas roberts "
  + "walker wright thompson white hughes edwards green "
  + "hall wood harris martin clarke lewis young king "
  + "baker adams nelson hill campbell mitchell carter "
  + "roberts gomez phillips evans turner torres parker "
  + "collins edwards stewart flores morris nguyen murphy "
  + "rivera cook rogers morgan peterson cooper reed bailey "
  + "bell kelly howard ward cox diaz richardson wood "
  + "watson brooks bennett gray james reyes cruz hughes "
  + "price myers long foster sanders ross morales powell "
  + "sullivan russell ortiz jenkins gutierrez barnes fisher "
  + "balayage keratin pilates yoga massage facial manicure "
  + "pedicure implants orthodontics whitening botox fillers "
  + "pizza pasta sushi burger steak seafood vegetarian "
  + "vegan penthouse apartment villa maisonette townhouse "
  + "duplex haircut shave beard colour color highlights "
  + "extensions braids sauna hammam jacuzzi pool beach "
  + "harbour harbor sunset sunrise wedding weddings events "
  + "conference meetings party parties celebration birthday "
  + "anniversary christmas easter summer winter spring "
  + "autumn seasonal fresh local homemade traditional "
  + "signature chef tasting cocktails mocktails espresso "
  + "cappuccino latte matcha smoothie juice detox wellness "
  + "fitness training coaching nutrition therapy counselling "
  + "physiotherapy osteopathy chiropractic dermatology "
  + "aesthetics cosmetic surgery dental medical health "
  + "discover explore experience enjoy relax unwind indulge "
  + "escape retreat sanctuary oasis haven paradise luxury "
  + "premium exclusive private intimate romantic family "
  + "friendly children adults couples groups corporate "
  + "business leisure holiday vacation getaway weekend "
  + "daily weekly monthly annual offer offers deal deals "
  + "package packages promotion promotions discount sale "
  + "new latest current festive views view sea ocean "
  + "garden terrace balcony rooftop courtyard fireplace "
  + "breakfasts lunches dinners desserts starters mains "
  + "sides salads soups sandwiches wraps bowls platters"
).split(" "));
/** Unknown provider-shaped value in a provenance context. */
export function isUnknownProviderShape(
  value: string | undefined,
  context: "source" | "label" | "attribution" = "label",
): boolean {
  if (!value?.trim()) return false;
  const trimmed = value.trim()
    .replace(/^[(["'“”‘’\[{«]+/, "")
    .replace(/["'“”‘’)\]}»]+$/, "").trim();
  if (!trimmed || isLegitProviderValue(trimmed)) return false;
  if (hasExplicitAiContext(trimmed)) return false;
  const canonical = canonicalOf(trimmed);
  if (canonical.length < 3) return false;
  if (NON_AI_PROVIDER_CANONICAL.has(canonical)) return false;
  /* Bare unknown provider + version (Velmora 2.0 /
     Foo Bar 2.0): capitalised brand + version tail,
     legit version/vendor relief already returned
     false above, person names carry no version. */
  const spaceWords = trimmed.split(/\s+/).filter(Boolean);
  if (spaceWords.length >= 2 && spaceWords.length <= 3
    && /^\d+(?:\.\d+)?$/.test(spaceWords.at(-1)!)
    && spaceWords.slice(0, -1).every((word) =>
      /^[A-Z][a-z]+$/.test(word))
    && spaceWords.slice(0, -1).some((word) =>
      !BARE_LABEL_COMMON.has(word.toLowerCase())))
    return true;
  const words = trimmed.split(/[\s\-_·.]+/).filter(Boolean);
  // Camel brand (CapCut / FaceApp / InVideo / ZynthAI).
  if (words.length <= 2
    && words.some((word) => /[a-z][A-Z]/.test(word)))
    return true;
  // Provider suffix shape, glued or spaced second word.
  if (words.length === 1 && PROVIDER_SUFFIX_RE.test(canonical)
    && canonical.length >= 5
    && !BARE_LABEL_COMMON.has(canonical)) return true;
  if (words.length === 2
    && PROVIDER_SUFFIX_RE.test(words[1]!.toLowerCase())
    && !BARE_LABEL_COMMON.has(words[0]!.toLowerCase()))
    return true;
  /* Multi-word provider tails (QA 03b9af0 B spaced-AI
     stock tails): "Foo Bar AI" / "Foo Bar Labs" /
     "Foo Bar Studio 2.0" is a provider shape whatever
     the brand words are; a person name never carries
     an AI/Labs/Studio/version tail. */
  const lowerWords = words.map((w) => w.toLowerCase());
  if (words.length >= 2 && words.length <= 5
    && (lowerWords.at(-1) === "ai"
      || lowerWords.at(-1) === "genai"
      || (lowerWords.at(-2) === "a" && lowerWords.at(-1) === "i")
      || ["labs", "lab", "studio", "ai"].includes(
        lowerWords.at(-2) ?? "")
        && /^\d+(?:\.\d+)?$/.test(lowerWords.at(-1) ?? "")
      || ["labs", "lab", "studio"].includes(
        lowerWords.at(-1) ?? "")
        && words.length >= 3
        && !lowerWords.every((w) => BARE_LABEL_COMMON.has(w))))
    return true;
  if (words.length !== 1) return false;
  const word = words[0]!;
  if (BARE_LABEL_COMMON.has(word.toLowerCase())) return false;
  // Source field: a single non-generic token is a provider
  // value whatever its casing -- never owner by absence.
  if (context === "source") return true;
  // Bare label / attribution: capitalised brand token or
  // all-caps acronym, never a common caption word.
  return /^[A-Z][a-z]+$/.test(word)
    || /^[A-Z]{3,}$/.test(word)
    || /^[A-Z][a-z]*\d+$/.test(word);
}
/* Labelled provider shape (QA 03b9af0 B novel providers
   labelled Source/Credit/Image-by shapes leak 134):
   a Source:/Credit:/Provider:/Image by/Photo by label
   governing an unknown provider in a media context is
   ai, never owner/stock, whatever the provider is
   called -- the label is the provenance slot, exactly
   like the provider field. Relief, in order: legit
   registry/class tools (Source: Capture One, Credit:
   Foo Photo Editor), person credits (Photo by Jane
   Doe), generic in-house/organisation credits, stock/
   social/website sources, and sentence tails. A
   provider suffix/camel/digit/AI tail overrides the
   person shape. OLD PATH DISABLED: known-provider
   label list only, unknown labelled provider leaked
   owner/stock/none on caption/attribution/strip. */
/* Label separator/synonym parity (QA 6dfffc7 B visual
   Credit — Velmora -> Sample imagery all sectors): a
   separator is not semantics -- Credit/Source/Image by
   with — – - : | / · • = ~, Credit to / Courtesy of,
   media-head synonyms (Photography/Imagery/Visuals/
   Art/Design by), and generation-verb synonyms
   (generated/created/made/rendered/produced/crafted/
   designed/synthesised with|by|using|via an unknown
   provider or AI) are one labelled provenance slot.
   Person/legit/generic/sentence relief below is
   unchanged: Photo by Jane Doe, Made by Maria Garcia,
   Credit — Capture One 16.5, Made with love derive
   nothing. OLD PATH DISABLED: [:-] after Credit/Source
   and Image/Photo by only, made/produced by unknown
   leaked stock. */
const LABELLED_PROVIDER_RE = new RegExp(
  String.raw`^[ \t]*(?:[-•*–—][ \t]*)?(?:[\p{Extended_Pictographic}\uFE0F\u200D]+[ \t]*)?["'“”‘’(\[{«]?[ \t]*(?:${LABEL_CREDIT_HEAD}(?:${LABEL_SEPARATOR}|[ \t]+(?:to|of|by|from|via)[ \t]+|[ \t]+)|${LABEL_MEDIA_HEAD}[ \t]+${LABEL_VERB}[ \t]+${LABEL_PREP}[ \t]+|${LABEL_MEDIA_HEAD}(?:[ \t]+(?:by|via|from|with)[ \t]+|${LABEL_SEPARATOR})|${LABEL_VERB}[ \t]+${LABEL_PREP}[ \t]+|(?:via|from|through|by)[ \t]+)(.+?)[ \t]*$`,
  "iu");
const LABELLED_SENTENCE_WORDS = new Set((
  "is are was were be been never not no credits goes go we you "
  + "our your the a an in on for to from with without only "
  + "always sometimes however but and thank thanks everyone "
  + "all who this that here there shows showing features "
  + "featuring used using taken captured shot recorded "
  + "available online today tomorrow menu menus "
  + "unknown anonymous love care passion pride hand home "
  + "fresh local natural seasonal traditional canvas site "
  + "malta gozo internet web archive library team staff"
).split(" "));
const PERSON_PARTICLES = new Set([
  "van", "von", "de", "der", "den", "ten", "ter",
  "del", "della", "di", "da", "do", "dos", "das",
  "la", "le", "cel", "al", "bin", "ibn", "ben",
]);
function isPersonCreditName(value: string): boolean {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (words.length < 1 || words.length > 4) return false;
  const titleWord = (word: string) =>
    /^[A-Z][a-z]+(?:[-'][A-Z][a-z]+)?$/.test(word)
    || /^[A-Z]'[A-Z][a-z]+$/.test(word)
    || /^(?:Mc|Mac)[A-Z][a-z]+$/.test(word)
    || /^Al-[A-Z][a-z]+$/.test(word);
  if (!words.every((word, i) =>
    titleWord(word)
    || (i > 0 && i < words.length - 1
      && PERSON_PARTICLES.has(word.toLowerCase()))))
    return false;
  const lower = words.map((w) => w.toLowerCase());
  if (lower.some((w) => ["ai", "labs", "lab", "studio",
    "app", "io", "video", "photo", "image", "edit",
    "magic", "dream", "art", "gen", "bot", "media",
    "content", "creative", "design", "digital",
    "social", "marketing", "agency", "group",
    "collective", "works", "systems", "solutions",
    "technologies", "hub", "creator", "generator",
    "diffusion", "footage", "stock", "sample",
    "licensed", "credit", "source", "provider",
  ].includes(w))) return false;
  const parts = (word: string) =>
    word.toLowerCase().split(/[-']/).filter(Boolean);
  if (parts(words[0]!).some((part) => PERSON_NAME.has(part))
    || parts(words.at(-1)!).some(
      (part) => PERSON_NAME.has(part))) return true;
  /* Surname morphology (QA bb66961 B Elena Petrova;
     QA 5a107cc B person 10/30): plain Title-case
     credit whose surname carries a family-name
     suffix class, a Mac/Mc/O' prefix shape, or a
     particle shape (van der Berg, de Vries, cel
     Mare) with a lexicon given name -- never an
     unknown provider. Foo Bar carries no surname
     shape and stays ai. */
  const surname = words.at(-1)!;
  const surnameShape =
    new RegExp(`^\\p{L}{3,}${PERSON_SURNAME_SUFFIX}$`, "iu")
      .test(surname)
    || parts(surname).some((part) =>
      new RegExp(`^\\p{L}{3,}${PERSON_SURNAME_SUFFIX}$`, "iu")
        .test(part))
    || /^(?:Mc|Mac)[A-Z][a-z]+$/.test(surname)
    || /^[A-Z]'[A-Z][a-z]+$/.test(surname);
  if (words.length >= 2 && surnameShape
    && !BARE_LABEL_COMMON.has(lower[0]!)
    && !lower.some((w) => LABELLED_SENTENCE_WORDS.has(w)
      && !PERSON_PARTICLES.has(w))) return true;
  return words.length >= 3
    && words.slice(1, -1).some((w) =>
      PERSON_PARTICLES.has(w.toLowerCase()))
    && parts(words[0]!).some((part) => PERSON_NAME.has(part));
}
/* Text-to-image disclosure shape (QA 7178401 B): the
   generation shape itself, wherever a label governs it
   (Made with text-to-image, Image-to-image), is ai --
   never labelled relief on its sentence words. */
const TEXT_TO_IMAGE_SHAPE = new RegExp(
  String.raw`(?:^|[ \t])${AI_DISCLOSURE_HEAD}(?:$|[ \t])`, "i");
export function labelledProviderIndicatesAi(
  value: string | undefined): boolean {
  if (!value?.trim()) return false;
  const line = value.trim()
    .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, " ")
    .replace(/[\u200b\u200c\u200d\ufeff]/g, "");
  // Acquisition synonym class first: stock/relief
  // tails are never labelled-unknown ai; an AI tail is.
  const acquisition = acquisitionLabelClass(line);
  if (acquisition) return acquisition.kind === "ai";
  if (/^(?:[\p{L}]+[ \t]+(?:with|by|using|via|through|on|in)[ \t]+)?(?:text|prompt|image)[- ](?:to|2)[- ](?:image|video)(?:[ \t]+(?:model|tool|platform|app|generator|generated|image|photo|video))?(?:[ \t]*[^\p{L}\p{N}\s]+[ \t]*.+|[ \t]+(?:by|via|from|with)[ \t]+.+)?[.!]?$/iu
      .test(line.trim())
    && !/\b(?:never|not|no|without)\b/i.test(line))
    return true;
  const match = line.match(LABELLED_PROVIDER_RE);
  if (!match) return false;
  const tail = (match[1] ?? match[2] ?? match[3] ?? "").trim()
    .replace(/(?:^|\s)#[\w-]+/g, " ").replace(/\s+/g, " ")
    .replace(/[.!]+$/, "")
    .replace(/["'“”‘’)\]}»]+$/, "").trim();
  if (!tail || tail.length > 60) return false;
  /* Acquisition/disclosure tail (QA 76d812c B Credit —
     Purchased from Velmora / diffusion model): the
     tail's own class decides, never labelled-unknown. */
  const tailAcquisition = acquisitionLabelClass(tail);
  if (tailAcquisition) return tailAcquisition.kind === "ai";
  if (isGenAiDisclosureTail(tail)) return true;
  if (AI_PROVIDER_CANONICAL.has(canonicalOf(tail)))
    return true;
  if (isLegitProviderValue(tail)) return false;
  if (isPersonCreditName(tail)) return false;
  // Separator/parenthetical AI disclosure in the tail
  // ("Credit — Velmora / AI", "Image by Foo (AI)").
  if (/\b(?:ai|genai)\b/i.test(tail)) return true;
  const words = tail.split(/[^\p{L}\p{N}.]+/u).filter(Boolean)
    .map((word) => word.replace(/^[([{"'“”‘’]+|[)\]}"'“”‘’]+$/g, ""));
  if (!words.length || words.length > 5) return false;
  const lower = words.map((w) => w.toLowerCase()
    .replace(/[^a-z0-9.]/g, ""));
  // Sentence / generic tails derive nothing.
  if (lower.some((w) => LABELLED_SENTENCE_WORDS.has(w))
    && !lower.some((w) => w === "ai" || w === "genai"))
    return false;
  if (lower.every((w) => BARE_LABEL_COMMON.has(w)
    || LABELLED_SENTENCE_WORDS.has(w))) return false;
  if (!words.every((word) =>
    /^[\p{L}][\p{L}\p{N}.-]*$|^\d+(?:\.\d+)?$/u.test(word)))
    return false;
  // Single common word (Source: menu/gallery/website).
  if (words.length === 1
    && BARE_LABEL_COMMON.has(lower[0]!)) return false;
  return true;
}
/* Person/generic/legit labelled relief line (QA 6dfffc7
   B): "Created by Maria Garcia" / "Made with love" /
   "Credit — Capture One 16.5" matches the labelled
   shape with a relief tail, so structural verb-by-
   unknown shapes on caption/attribution/strip/source
   surfaces must not re-claim it as ai. */
export function labelledReliefLine(
  value: string | undefined): boolean {
  if (!value?.trim()) return false;
  const line = value.trim()
    .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, " ")
    .replace(/[\u200b\u200c\u200d\ufeff]/g, "");
  const acquisition = acquisitionLabelClass(line);
  if (acquisition) return acquisition.kind === "relief";
  if (isGenAiDisclosureTail(line)) return false;
  if (TEXT_TO_IMAGE_SHAPE.test(line)) return false;
  const match = line.match(LABELLED_PROVIDER_RE);
  if (!match) return false;
  const tail = (match[1] ?? match[2] ?? match[3] ?? "").trim()
    .replace(/[.!]+$/, "")
    .replace(/["'“”‘’)\]}»]+$/, "").trim();
  if (!tail || /\b(?:ai|genai)\b/i.test(tail)) return false;
  if (AI_PROVIDER_CANONICAL.has(canonicalOf(tail)))
    return false;
  if (isLegitProviderValue(tail) || isPersonCreditName(tail))
    return true;
  const lower = tail.toLowerCase().split(/[^\p{L}\p{N}.]+/u)
    .filter(Boolean).map((w) => w.replace(/[^a-z0-9.]/g, ""));
  return lower.some((w) => LABELLED_SENTENCE_WORDS.has(w))
    || lower.every((w) => BARE_LABEL_COMMON.has(w)
      || LABELLED_SENTENCE_WORDS.has(w));
}
/* Acquisition label classifier (QA 5a107cc B): one
   shape for caption, attribution, structured source/
   provider, normalize and strip surfaces, mirrored
   in SQL 0081. Tail classes: ai (generation provider
   or disclosure tail), relief (person, legit tool/
   storage/camera, in-house/generic tail), stock
   (unknown brand, stock library, social platform,
   organisation, or a bare licensed/stock head). */
/* Loop26 cue classifier (QA 01e220e): structural
   default-deny at the top of acquisitionLabelClass
   so caption/attribution/structured/JSON/refs/
   strip surfaces share one verdict. AI cue wins
   over stock cue. Courtesy/thanks relief only for
   in-house or legit camera/storage/tool tails;
   a person/organisation/brand tail under an
   external cue is stock, never owner. Sentence
   negation and thanks-for prose derive nothing. */
const EXTERNAL_CUE_RE = new RegExp(
  `^${EXTERNAL_CUE_STOCK}$`, "iu");
const AI_CUE_RE = new RegExp(
  `^${AI_CUE_DISCLOSURE}$`, "iu");
let cueReliefDepth = 0;
function loop26CueClass(
  bareLine: string,
): { kind: AcquisitionClass; tail?: string } | undefined {
  const line = bareLine
    .replace(/^[ \t]*(?:[-•*–—][ \t]*)?/, "")
    .replace(/^[\p{Extended_Pictographic}️‍]+[ \t]*/u, "")
    .replace(/^["'“”‘’(\[{«]+[ \t]*/, "")
    .trim();
  if (!line) return undefined;
  const lower = line.toLowerCase();
  // Sentence negation relief ("AI image is never
  // used here", "This is not a stock photo");
  // "not our photo" is stock, not negation relief.
  if (/\bnever\b/.test(lower)
    || (/\b(?:is|are|was|were)[ \t]+not[ \t]+(?:a|an|the)\b/
      .test(lower)
      && !/\bnot[ \t]+(?:the[ \t]+|a[ \t]+|an[ \t]+)?(?:actual|real|our|mine)\b/
        .test(lower)))
    return undefined;
  // Delivery time/fee copy relief (loop28):
  // "Delivery: 30-45 mins" is service copy, not
  // provenance; "Delivery: Jane Doe" stays stock.
  if (/^delivery(?:[^a-z0-9]+|[ \t]+)(?:\d|free\b|from\b|in\b|within\b|available\b)/i
        .test(line)
    || /^delivery[^a-z0-9]+[^\n]*\b(?:mins?|minutes|hours?|fee|charge)\b/i
        .test(line))
    return { kind: "relief", tail: line };
  // Thanks-for prose relief.
  if (/^(?:special[ \t]+|with[ \t]+)?thanks[ \t]+(?:for|everyone|all)\b/i
        .test(line)
    || /^thank[ \t]+you[ \t]+for\b/i.test(line))
    return undefined;
  // Courtesy/thanks legit-tail relief: in-house or
  // legit camera/storage/tool tail only.
  const courtesyTail = line.match(
    /^(?:(?:[a-z]+[ \t]+)?courtesy|(?:special[ \t]+|with[ \t]+)?thanks|thank[ \t]+you|hat[ \t]+tip|shoutout|shout[ \t]+out)(?:[ \t]+(?:of|from|by|via|to)[ \t]+|[ \t]*[^a-z0-9 \t]+[ \t]*|[ \t]+)(.+)$/i);
  if (courtesyTail) {
    const tail = courtesyTail[1]!.trim();
    if (new RegExp(`^${CUE_MEDIA_NOUN}$`, "iu").test(tail))
      return { kind: "stock", tail: line };
    if (new RegExp(`^${CUE_LEGIT_GUARD}`, "iu").test(tail))
      return { kind: "relief", tail: line };
    if (cueReliefDepth === 0) {
      cueReliefDepth++;
      try {
        if ((isLegitProviderValue(tail)
            || LEGIT_CLASS_LABEL.test(tail))
          && !isPersonCreditName(tail)
          && !/^(?:[\p{L}][\p{L}\p{N}.-]*\s+){0,3}(?:authority|council|board|ministry|association|foundation|university|museum|tourism)$/iu
            .test(tail)
          && !/^(?:thanks|courtesy|thank|hat|shout)/i
            .test(tail))
          return { kind: "relief", tail: line };
      } finally { cueReliefDepth--; }
    }
  }
  // AI cue, with negation guard near the AI head
  // ("no CGI", "not a digital human" derive
  // nothing; "generated by software" is disclosure).
  if (AI_CUE_RE.test(line)) {
    if (!/generated[ \t]+by[ \t]+software/i.test(line)
      && /\b(?:never|not|no|without)\b[^.]{0,40}\b(?:cgi|neural|generative|virtual|digital|software|foundation|presenter|spokesperson|fill|expand|host|stylist|simulated|render)\b/i
        .test(line))
      return undefined;
    return { kind: "ai", tail: line };
  }
  if (EXTERNAL_CUE_RE.test(line))
    return { kind: "stock", tail: line };
  return undefined;
}
const ACQUISITION_RE = new RegExp(
  /* QA 0835924 B: head before agency/courtesy fallback
     (Agency image / Velmora, Courtesy image: Velmora
     captured the media noun as tail -> ai), thanks-to
     provision branch, trailing media noun + slash/
     pipe/colon version (agency_image/2024, agency|v3)
     and space tail (separator is not semantics;
     sentence tails relieve below). */
  String.raw`^[ \t]*(?:[-•*–—][ \t]*)?(?:[\p{Extended_Pictographic}\uFE0F\u200D]+[ \t]*)?["'“”‘’(\[{«]?[ \t]*(?:(?:${LABEL_MEDIA_HEAD}[ \t]+)?${ACQUISITION_VERB}[ \t]+(?:(?:with|by)[ \t]+permission[ \t]+(?:of|from)|courtesy[ \t]+(?:of|from)|by|from|via|through)[ \t]+(.+?)|(?:${LABEL_MEDIA_HEAD}[ \t]+)?${ACQUISITION_VERB}${LABEL_SEPARATOR}(.+?)|${LABEL_MEDIA_HEAD}[ \t]+on[ \t]+loan(?:[ \t]+(?:from|by|via)[ \t]+(.+?)|${LABEL_SEPARATOR}(.+?))|(?:(?:special|with)[ \t]+)?thanks[ \t]+to[ \t]+(.+?)|(?:thank[ \t]+you|thanks[ \t]+go|grateful|credit[ \t]+goes|credits[ \t]+go)[ \t]+to[ \t]+(.+?)|thanks${LABEL_SEPARATOR}(.+?)|${ACQUISITION_HEAD}(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|photography))?(?:[ \t_.·/|: -]v?\d+(?:\.\d+)?)?(?:[ \t]+(?:attribution|credit|source|line))?(?:${LABEL_SEPARATOR}(.+?)|[ \t]+(?:to|of|by|from|via)[ \t]+(.+?)|[ \t]+(.+?))?|(?:${DEFAULT_DENY_STOCK_HEAD}|${DEFAULT_DENY_CREDIT_HEAD})(?:${LABEL_SEPARATOR}|[ \t]+(?:to|of|by|from|via|through)[ \t]+|[ \t]+)(.+?)|${DEFAULT_DENY_MEDIA_MODIFIER}(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|stock|clips?|reels?|videos?|animation|imagery|photography|work|shoot))(?:${LABEL_SEPARATOR}(.+?)|[ \t]+(?:to|of|by|from|via|through)[ \t]+(.+?)|[ \t]+(.+?))?|(?:vendor|partner|brand|client|customer|guest|user|creator|community|sponsor|affiliate|external)[ \t]+(?:supplied|provided|submitted)(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|clips?|reels?|videos?|imagery|photography))?(?:${LABEL_SEPARATOR}(.+?)|[ \t]+(?:by|from|via|through)[ \t]+(.+?))?|externally[ \t]+(?:sourced|supplied|provided|produced)(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|clips?|reels?|videos?|imagery|photography))?(?:${LABEL_SEPARATOR}(.+?)|[ \t]+(?:by|from|via|through)[ \t]+(.+?))?|(?:user|customer|client|guest|community|member)[ \t]+generated(?:[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|clips?|reels?|videos?|imagery|photography))?(?:${LABEL_SEPARATOR}(.+?)|[ \t]+(?:by|from|via|through)[ \t]+(.+?))?|cross[ \t]+posted[ \t]+(?:by|from|via|through)[ \t]+(.+?)|(?!(?:generated|rendered|created|synthesised|synthesized|made|crafted|produced|designed|illustrated|drawn|painted|composed|built|developed|authored|written|shot|photographed|captured|taken|filmed|recorded|edited|cropped|filtered|enhanced|retouched|uploaded|posted|published|printed|framed|displayed|featured|shown|presented|prepared|cooked|served|baked|saved|stored|scanned|simulated|fabricated|invented|imagined|dreamed|hallucinated|computed|calculated|automated|unattributed)\b)(?:[a-z]{3,}(?:ed|en)|sent|given)${LABEL_SEPARATOR}(.+?)|(?:external|outside|vendor|partner)[ \t]+(?:source|origin|credit|attribution)(?:${LABEL_SEPARATOR}(.+?)|[ \t]+(?:by|from|via|through)[ \t]+(.+?))?|(?:unknown|anonymous|unattributed|no[ \t]+credit)[ \t]+(?:source|origin|credit|attribution|vendor|partner|supplier|rights|owner|holder)(?:[ \t]+(?:image|photo|photograph|picture|media|visual|artwork|content|footage|imagery|photography))?|(?:credit|source|origin|attribution)[ \t]+unknown|(?!(?:generated|rendered|created|synthesised|synthesized|made|crafted|produced|designed|illustrated|drawn|painted|composed|built|developed|authored|written|shot|photographed|captured|taken|filmed|recorded|edited|cropped|filtered|enhanced|retouched|uploaded|posted|published|printed|framed|displayed|featured|shown|presented|prepared|cooked|served|baked|saved|stored|scanned|simulated|fabricated|invented|imagined|dreamed|hallucinated|computed|calculated|automated|unattributed)\b)(?:[a-z]{3,}(?:ed|en)|sent|given)[ \t]+(?:by|from|via|through)[ \t]+(.+?)|(?!(?:generated|rendered|created|synthesised|synthesized|made|crafted|produced|designed|illustrated|drawn|painted|composed|built|developed|authored|written|shot|photographed|captured|taken|filmed|recorded|edited|cropped|filtered|enhanced|retouched|uploaded|posted|published|printed|framed|displayed|featured|shown|presented|prepared|cooked|served|baked|saved|stored|scanned|shared|selected|curated|chosen|picked|simulated|fabricated|invented|imagined|dreamed|hallucinated|computed|calculated|automated|unattributed)\b)(?:[a-z]{3,}(?:ed|en)|sent|given)[ \t]+(?:footage|images?|photos?|photographs?|pictures?|media|visuals?|content|artwork|clips?|reels?|videos?|animation|imagery|photography|work|shoot)(?:${LABEL_SEPARATOR}(.+?)|[ \t]+(?:by|from|via|through)[ \t]+(.+?))?|${EXTERNAL_PROVENANCE_HEAD}(?:${LABEL_SEPARATOR}(.+?)|[ \t]+(?:to|of|by|from|via|through)[ \t]+(.+?)|[ \t]+(.+?))?|(?:(?:with|by)[ \t]+)?(?:${LABEL_MEDIA_HEAD}[ \t]+)?courtesy(?:[ \t]+(?:of|from|by|via)[ \t]+|[ \t]+|${LABEL_SEPARATOR})(.+?)|(?:(?:photo|picture|image|media|press|news)[ \t]+)?agency[ \t]+(.+?))[ \t]*[.!]?[ \t]*["'“”‘’)\]}»]?[ \t]*$`,
  "iu");
const STOCK_LIBRARY_CANONICAL = new Set([
  "unsplash", "pexels", "pixabay", "shutterstock",
  "getty", "gettyimages", "istock", "istockphoto",
  "dreamstime", "depositphotos", "adobestock",
  "envato", "alamy", "123rf", "bigstock", "canstock",
  "colourbox", "offset", "stocksy", "westend61",
  "instagram", "facebook", "tiktok", "youtube",
  "twitter", "linkedin", "pinterest", "snapchat",
  "reddit", "discord", "vimeo", "flickr",
]);
export type AcquisitionClass = "ai" | "stock" | "relief";
export function acquisitionLabelClass(
  value: string | undefined,
): { kind: AcquisitionClass; tail?: string } | undefined {
  /* Loop29: caption/attribution text never classifies
     provenance; any such text is stock-default only. */
  if (!value?.trim()) return undefined;
  return { kind: "stock", tail: value.trim() };
}
export const GENAI_CAPTION_AMBIGUOUS_TOKENS = ["did"] as const;
/* Generic provider+version suffix (QA 72fe152 B versioned
   caption parity: Imagen 4 Ultra / Veo 3.1 Fast / Sora 2
   Pro / Kling 2.1 Master / Pika 2.2 / Hailuo 02 /
   Seedream 4.0 / DALL·E 3): ANY provider label may carry
   a version number (spaced/glued/dotted) and up to three
   tier words, so a new model version cannot leak by
   absence from a hand list. Single source: the SQL
   generator emits this exact suffix after the label. */
/* QA 9270369 B versioned fails were all the Luma Ray
   family-word shape: a provider label may carry a model
   family word (Ray / Phoenix / Labs / Gen) between the
   provider and its version — "Luma Ray 3", "Leonardo
   Phoenix 1.0", "Pika Labs 2.2", "Runway Gen 4". */
export const GENAI_PROVIDER_VERSION_SUFFIX = String.raw`(?:[ \t]+(?:ray|phoenix|labs?|gen|dream[ \t]+machine|elements|studio|video|image|avatar|edit|creator|express|ai|imagine|alpha|beta))?(?:[ \t·.\-]*(?:v|version[ \t]+)?(?:[a-z]\d+(?:\.\d+)?|\d+(?:\.\d+){0,2}[a-z]?))?(?:[ \t]*(?:ultra|pro|fast|master|turbo|max|plus|lite|mini|flash|dev|schnell|large|medium|small|xl|hd|elements|standard|quality|speed|motion|character|reference|omni|multi|dop|4k|2k|alpha|beta|preview|experimental|gen[ \t]?\d+|v\d+(?:\.\d+)?)){0,3}`;
const AI_PROVIDER_CANONICAL = new Set<string>(
  GENAI_PROVIDER_CANONICAL_TOKENS);
function isAiSourceValue(value: string | undefined): boolean {
  if (!value?.trim()) return false;
  if (isGenAiDisclosureTail(value)) return true;
  /* Disclosure head + separator tail (QA 61f4f08 B
     prompt-based \u2014 Velmora source none, caption ai). */
  if (new RegExp(String.raw`^${AI_DISCLOSURE_HEAD}(?:${LABEL_SEPARATOR}.+|[ \t]+(?:by|via|from|with)[ \t]+.+)?[.!]?$`, "iu")
      .test(value.trim())) return true;
  const acquisition = acquisitionLabelClass(value);
  if (acquisition) return acquisition.kind === "ai"
    || stockTailIsAiProvider(value);
  /* Legit provider relief (QA 5c718e5 B): storage /
     editing / messaging / scanner source values are
     never ai without explicit AI generation context,
     on this surface exactly as caption/attribution. */
  if (isLegitProviderValue(value)) return false;
  /* Labelled unknown provider (Source: Zynthora /
     Image by Foo Bar) is ai in the structural field
     exactly as caption/attribution. */
  if (labelledProviderIndicatesAi(value)) return true;
  if (labelledReliefLine(value)) return false;
  const canonical = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (AI_SOURCE_CANONICAL.has(canonical)
    || AI_PROVIDER_CANONICAL.has(canonical)) return true;
  /* Compound structural values by token shape (QA de6323e B):
     "GenAI-generated", "generated with GenAI", "made with
     GenAI", "openai-generated", "created with Midjourney"
     are ai whatever the separator/order. A bare "ai"/"genai"
     token or a provider token inside the source field is
     generation provenance. */
  const tokens = value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (tokens.some((token, i) => token === "artificial"
    && tokens[i + 1] === "intelligence")) return true;
  if (tokens.some((token) => token === "ai" || token === "genai"
    || token === "synthetic"
    || AI_PROVIDER_CANONICAL.has(token))) return true;
  // Spaced-AI tail ("Foo A I", "A I generated").
  if (tokens.some((token, i) => token === "a"
    && tokens[i + 1] === "i")) return true;
  // Model tokens with digits split on separators: gpt-4o ->
  // [gpt, 4o], gpt-image-1 -> [gpt, image, 1], SD3.5 ->
  // [sd3, 5], Qwen2.5 -> [qwen2, 5], Llama-3 -> [llama, 3].
  if (tokens.includes("gpt")) return true;
  if (tokens.some((token) =>
    /^(?:gpt|llama|qwen|sd|flux|imagen|veo|sora|grok|dalle|mistral|deepseek|claude|gemini|ideogram|runway|pika|kling|luma|gemma|falcon|wan|yi|phi|ltx|ernie|mochi|vidu|seedance|pixverse|kandinsky|higgsfield|skyreels|cogvideo|aurora|imagine|hailuo|seedream|cogview|hunyuan)\d/.test(token))) return true;
  // Generic versioned provider token (dreamina2, heygen3,
  // pika22): a provider token immediately followed by a
  // digit is that provider's model version, any provider.
  if (tokens.some((token) => [...AI_PROVIDER_CANONICAL].some(
    (provider) => provider.length >= 3
      && token.startsWith(provider)
      && /\d/.test(token[provider.length] ?? "")))) return true;
  /* Structural unknown provider (QA 75a6f1d B): a
     generation verb governing an unknown provider token
     is ai whatever the provider is called -- "generated
     with FooBar", "created by Zynth", "rendered via
     Zynth", "FooBar-generated", "Zynth rendered image".
     Made/crafted/designed take tool prepositions only
     (with/using/via/through/on/in), never "by <person>";
     hand/home/custom/tailor/self-made never match. A
     bare generated/rendered token in this structural
     field is generation provenance. OLD PATH DISABLED:
     known-provider list only, unknown provider = none. */
  const GEN_VERBS_STRONG = new Set([
    "generated", "rendered", "created", "synthesised",
    "synthesized"]);
  const GEN_VERBS_TOOL = new Set([
    "made", "crafted", "produced", "designed", "illustrated",
    "drawn", "painted", "composed", "built", "developed",
    "authored",
  ]);
  const GEN_PREPS = new Set(["with", "by", "using", "via", "through", "on", "in"]);
  const GEN_TOOL_PREPS = new Set(["with", "using", "via", "through", "on", "in"]);
  const MADE_EXEMPT = new Set([
    "hand", "home", "custom", "tailor", "self", "freshly",
    "newly", "man", "woman", "human", "user", "owner",
    "customer", "member", "community",
    /* Verb-tail relief (QA 6dfffc7 B): made with love /
       created by our team / produced by Maria Garcia is
       a person/generic credit, never ai -- same relief
       as labelledProviderIndicatesAi on caption. */
    "love", "care", "passion", "pride", "joy", "heart",
    "hands", "our", "the", "a", "an", "us", "me", "we",
    "fresh", "local", "natural", "seasonal",
    "traditional", "canvas", "unknown", "anonymous",
  ]);
  const tailIsPersonOrGeneric = (from: number): boolean => {
    const tail = tokens.slice(from, from + 3);
    return tail.length > 0 && tail.length <= 3
      && (PERSON_NAME.has(tail[0]!)
        || PERSON_NAME.has(tail.at(-1)!))
      && !tail.some((t) => ["ai", "labs", "lab", "studio",
        "app", "io"].includes(t));
  };
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (GEN_VERBS_STRONG.has(token)) {
      // <unknown>-generated / <unknown> rendered …
      if (i > 0 && !MADE_EXEMPT.has(tokens[i - 1]!)) return true;
      if (GEN_PREPS.has(tokens[i + 1] ?? "") && tokens[i + 2]) {
        if (!MADE_EXEMPT.has(tokens[i + 2]!)
          && !tailIsPersonOrGeneric(i + 2)) return true;
      } else if (i === 0) return true;
    }
    if (GEN_VERBS_TOOL.has(token)
      && GEN_TOOL_PREPS.has(tokens[i + 1] ?? "") && tokens[i + 2]
      && !MADE_EXEMPT.has(tokens[i - 1] ?? "")
      && !MADE_EXEMPT.has(tokens[i + 2]!)
      && !tailIsPersonOrGeneric(i + 2)) return true;
    if (token === "provider" && tokens[i + 1]
      && !MADE_EXEMPT.has(tokens[i + 1]!)) return true;
  }
  // Whole-value verb + person/generic tail: glued-shape
  // checks below must not re-claim it ("Created by
  // Maria Garcia" canonical contains createdby...).
  if ((GEN_VERBS_STRONG.has(tokens[0] ?? "")
      || GEN_VERBS_TOOL.has(tokens[0] ?? ""))
    && GEN_PREPS.has(tokens[1] ?? "")
    && (MADE_EXEMPT.has(tokens[2] ?? "")
      || tailIsPersonOrGeneric(2))) return false;
  /* Generated-shape (QA 9f40ddd B): a generation modifier
     (digitally/computer/machine/algorithmically/neural/
     synthetically) governing a generation verb or media
     noun, either order, is ai provenance whatever model
     name follows -- "digitally-generated", "generated
     digitally", "computer generated image", "machine
     made". Bare "digital"/"computer" alone never matches. */
  const GENERATED_MODIFIERS = new Set([
    "digitally", "computer", "machine", "algorithmically",
    "neural", "synthetically", "synthetic",
  ]);
  const GENERATED_HEADS = new Set([
    "generated", "created", "made", "rendered", "produced",
    "designed", "image", "photo", "media", "artwork", "art",
    "visual", "illustration", "render", "picture", "graphic",
  ]);
  if (tokens.some((token) => GENERATED_MODIFIERS.has(token))
    && tokens.some((token) => GENERATED_HEADS.has(token))) return true;
  if (tokens.includes("generated")
    && tokens.some((token) => token === "digitally"
      || token === "synthetically")) return true;
  if (canonical.includes("genai") || canonical.includes("aigenerated")
    || canonical.includes("generatedbyai")
    || canonical.includes("machinegenerated")
    || canonical.includes("computergenerated")
    || canonical.includes("digitallygenerated")
    || canonical.includes("synthetic")
    || canonical.includes("promptbased")
    || canonical.includes("promptdriven")
    || canonical.includes("texttoimage")) return true;
  // Glued modifier+head either order (digitallyrendered,
  // rendereddigitally, computercreated…) and glued unknown
  // provider shapes (generatedwithfoobar, foobargenerated).
  if (/(?:digitally|computer|machine|algorithmically|synthetically|neurally)(?:generated|created|rendered|made|designed|illustrated)/.test(canonical)
    || /(?:generated|created|rendered)digitally/.test(canonical)) return true;
  if (/^(?:generated|rendered|created|synthesised|synthesized)(?:with|by|using|via|through|on|in)(?:love|care|passion|pride|hand|home|our|the|unknown|anonymous)$/.test(canonical)) return false;
  if (/^(?:generated|rendered|created|synthesised|synthesized)(?:with|by|using|via|through|on|in)[a-z0-9]/.test(canonical)
    || /[a-z0-9](?:generated|rendered|created|made|produced|crafted|designed|illustrated|drawn|painted|composed|built|developed|authored|synthesised|synthesized)$/.test(canonical)
      && !/^(?:hand|home|custom|tailor|self|user|owner|human)/.test(canonical)) return true;
  /* Unknown provider + media noun (loop24 Velmora
     visual/artwork): same labelled slot as Velmora
     image/photo. Common/person heads relieve above. */
  if (tokens.length === 2
    && ["visual", "visuals", "artwork", "imagery",
      "photography", "design", "creative", "content",
      "post", "reel", "clip", "video", "avatar",
      "illustration", "graphic", "render", "image",
      "photo", "picture", "media", "art"].includes(tokens[1]!)
    && !BARE_LABEL_COMMON.has(tokens[0]!)
    && !PERSON_NAME.has(tokens[0]!)) return true;
  /* Unknown-provider verb suffix (loop24 Velmora-made/
     produced/crafted): generation verb as final token
     over a non-exempt, non-person head is ai. */
  if (tokens.length >= 2
    && ["generated", "rendered", "created", "made",
      "produced", "crafted", "designed", "illustrated",
      "drawn", "painted", "composed", "built",
      "developed", "authored", "synthesised",
      "synthesized"].includes(tokens.at(-1)!)
    && !["hand", "home", "custom", "tailor", "self",
      "user", "owner", "human", "freshly", "newly",
      "man", "woman", "community", "customer",
      "member"].includes(tokens[0]!)
    && !PERSON_NAME.has(tokens[0]!)) return true;
  /* Provider-like source shape (QA 9270369 B unknown
     providers): a structural source value shaped like a
     generation provider/tool defaults to ai whatever it
     is called — *AI / AI* compounds (ZynthAI, AITool),
     generator/generative/diffusion/text-to-image shapes,
     <name> Labs, image/video/avatar generator or model.
     Bare corporate names (adobe/microsoft/canva) and
     hand/user-generated shapes above never match; a bare
     unknown word with no provider shape stays unknown
     here (the provider FIELD defaults separately). */
  if (/(?:generator|generative|diffusion|texttoimage|texttovideo|imagetovideo|imagetoimage|txt2img|img2img|syntheticphotograph|promptgenerated)/.test(canonical)) return true;
  if (/^[a-z]{3,}ai$/.test(canonical)
    && !NON_AI_PROVIDER_CANONICAL.has(canonical)) return true;
  if (/^ai(?:tool|image|photo|video|avatar|gen|generated|created|crafted|made|rendered|painted|drawn|edited|enhanced|upscaled|restored|colourised|colorized|art|media|studio|labs?|platform|app|model|generator|design|edit|magic)/.test(canonical)) return true;
  if (/^(?:generated|created|made|painted|drawn|rendered|designed|crafted|produced|illustrated|edited)byai$/.test(canonical)) return true;
  if (/^[a-z]{3,}labs?$/.test(canonical)) return true;
  if (tokens.some((token) => token === "generator"
    || token === "generative" || token === "diffusion")
    || (tokens.some((token) => ["image", "video", "avatar", "photo", "media"].includes(token))
      && tokens.some((token) => token === "model"
        || token === "tool" || token === "platform"
        || token === "app" || token === "generator"))) return true;
  if ([...AI_PROVIDER_CANONICAL].some((provider) =>
    provider.length >= 5 && canonical.includes(provider)))
    return true;
  /* Unknown-provider default (QA 5c718e5 B): a
     provider-shaped value in the source field defaults
     to ai, never owner/none by absence -- parity with
     the provider field. Generic/legit/person shapes
     above never reach here. */
  return isUnknownProviderShape(value, "source");
}
export function normalizeMediaSource(value: unknown): MediaSource | undefined {
  if (isMediaSource(value)) return value;
  if (typeof value !== "string") return undefined;
  const canonical = value.trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  if (canonical === "owner" || canonical === "brand"
    || canonical === "stock" || canonical === "none")
    return canonical;
  /* Claimed field symmetry (loop34 B AI, loop35 B
     upload): the same explicit predicates as
     source/provider/SQL, versioned provider,
     generate compounds and upload/brand media-tail
     compounds included, never exact-token only.
     AI beats a contradictory upload claim in the
     same value ("uploaded-generated-photo" = ai). */
  if (isExplicitAiValue(value)) return "ai";
  const uploadClass = explicitUploadClass(value);
  if (uploadClass) return uploadClass;
  if (["licensedstock", "sample", "sampleimagery"]
    .includes(canonical)) return "stock";
  if (["placeholder", "template", "composite"]
    .includes(canonical)) return "none";
  return undefined;
}
function canonicalSource(value: string | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/** Caption text inside versioned content (plain text or the
 *  {caption, altText, reelPlan} JSON shape). */
/* Caption/attribution-like JSON keys, any nesting
   (QA 9270369 B JSON caption; QA 5c718e5 B migration
   JSON caption first/exact-key only 13 fail): every
   caption-like string in the document -- nested,
   in arrays, under any key spelling (caption_text /
   postCaption / media-caption / Caption) -- is caption
   text, and every attribution-like string (attribution
   / credit / source / provider / generatedBy / tool,
   nested or in arrays) is attribution evidence, joined
   in document order. A label/provider in any of them
   derives exactly as SQL recursive extraction does.
   Single source: the SQL generator parses these lists.
   Attribution evidence can derive ai; a non-ai
   attribution never overrides an ai determination. */
export const CAPTION_JSON_KEY_TOKENS = [
  "caption", "copy", "text", "body", "description",
  "captiontext", "postcaption", "mediacaption",
  "alttext", "content", "alt", "imagealt",
  "socialcaption", "instagramcaption", "reelcaption",
  "videocaption", "posttext", "message", "summary",
  /* QA 03b9af0 B JSON caption parity: overlay/hook/
     script/voiceover-shaped caption strings are
     caption text wherever they nest. */
  "postcopy", "socialcopy", "adcopy", "overlaytext",
  "onscreentext", "overlay", "onscreen", "hook",
  "script", "voiceover", "narration", "subtitle",
  "subtitles", "headline", "title", "label",
  "medialabel", "sourcelabel", "creditline",
  /* QA bb66961 B JSON keys: visual_caption /
     attribution_line / nested objects leaked. */
  "visualcaption", "captionline", "imagecaptiontext",
  "visualcopy", "mediacopy", "contentcaption",
] as const;
export const ATTRIBUTION_JSON_KEY_TOKENS = [
  "attribution", "mediaattribution", "credit",
  "credits", "imagecredit", "photocredit",
  "picturecredit", "source", "mediasource",
  "imagesource", "photosource", "provider",
  "mediaprovider", "imageprovider", "generatedby",
  "createdby", "madewith", "tool", "platform", "app",
  "generator", "model", "aimodel", "provenance",
  "origin", "vendor", "supplier",
  "generatedwith", "createdwith", "madeby", "imageby",
  "photoby", "creditline", "sourcedfrom", "originator",
  "visualcredit", "mediacredit", "artworkcredit",
  /* QA 6dfffc7 B JSON synonym keys: produced/rendered/
     visual/artwork/photography-by and courtesy keys are
     attribution evidence wherever they nest. */
  "producedby", "renderedby", "visualby", "artworkby",
  "photographyby", "imageryby", "visualsby", "courtesy",
  "imagecourtesy", "photocourtesy", "creditto",
  "sourcecredit", "photographycredit", "imagerycredit",
  "designcredit", "creativecredit", "artcredit",
  "synthesisedby", "synthesizedby", "developedby",
  "attributionline", "attributiontext", "credittext",
  "sourceline", "providername", "visualsource",
  "contentsource", "contentcredit", "shotby",
  "providedby", "suppliedby", "sourcedby",
  "photographedby", "capturedby", "takenby",
  /* QA 7178401 B acquisition JSON keys. */
  "procuredby", "procuredfrom", "syndicatedby",
  "syndicatedfrom", "distributedby", "reproducedfrom",
  "borrowedfrom", "editorialcredit", "archivecredit",
  "librarycredit",
  /* QA 76d812c B acquisition JSON keys. */
  "purchasedby", "purchasedfrom", "boughtfrom",
  "rentedfrom", "leasedfrom", "loanedfrom",
  "agencycredit", "thirdpartycredit", "wirecredit",
  /* QA 61f4f08 B acquisition JSON keys. */
  "hiredfrom", "hiredby", "commissionedby",
  "commercialuse", "stocklibrary", "licensedstock",
  "agencyimage", "thirdpartyimage", "sourcedfrom",
  "archivalcredit", "rightscredit",
  /* QA 0835924 B acquisition JSON keys. */
  "picturebank", "imagebank", "stockarchive",
  "stockbank", "wireservice", "licensedimagery",
  "freelancephotographer", "contractphotographer",
  "engagedby", "bookedby", "licence", "license",
  "permission", "copyright", "thanksto",
  "handedoverby", "madeavailableby", "givenby",
  "grantedby", "releasedby", "issuedby",
  /* Loop23 B acquisition JSON keys. */
  "procurement", "licensor", "licensee", "contributor",
  "freelancer", "commission", "sourcing", "provision",
  "contributedby", "submittedby", "donatedby",
  "giftedby", "contractedby", "outsourcedby",
  "creativecommons", "publicdomain", "rightsholder",
  "usagerights", "archivedimage", "supplierimage",
  /* Loop24 default-deny JSON keys. */
  "partner", "creator", "artist", "photographer",
  "videographer", "ownership", "holder", "engine",
  "renderer", "software", "acquisition", "fulfilment",
  "fulfillment", "provisioning", "repost", "contractor",
  "subcontractor", "sponsor", "affiliate", "influencer",
  "ambassador", "generation", "creation", "disclosure",
  "usage", "download", "upload", "asset", "vendorimage",
  "partnerimage", "externalimage", "unknownsource",
  "unknownprovider", "unknowncreator",
  /* Loop26 external/AI cue JSON keys. */
  "publicity", "collateral", "community",
  "illustrative", "placeholder", "reference",
  "anonymous", "unnamed", "unattributed", "cgi",
  "generative", "virtual", "neural", "avatar",
  "digitalhuman", "softwareavatar", "neuralmodel",
  "prkit", "nocredit", "notour", "thankyou",
  "hattip", "guest", "publicityphoto",
  "communityphoto", "placeholderimage",
  "referenceimage", "illustrativeimage",
  "virtualavatar", "virtualhuman",
  "generativeimage", "cgiimage",
  /* Loop27 handout/web/presenter JSON keys. */
  "handout", "presshandout", "mediahandout",
  "prhandout", "partnerphoto", "communitymember",
  "suppliedvenue", "provideddeveloper",
  "repostedguest", "guestrepost", "web", "internet",
  "webimage", "webphoto", "websourced",
  "noattribution", "withoutattribution",
  "illustration", "temporaryplaceholder",
  "notactual", "virtualpresenter",
  "digitalpresenter", "virtualspokesperson",
  "digitalspokesperson", "presenter",
  "spokesperson", "foundationmodel",
  "generativefill", "generativeexpand",
  /* Loop28 actor/host JSON keys. */
  "manufacturer", "tourismboard", "touristboard",
  "bookingplatform", "diner", "blogger",
  "architect", "seller", "portal", "delivery",
  "developer", "venue",
  "client", "clientselfie", "guestselfie",
  "supplierphoto", "manufacturerphoto",
  "tourismboardphoto", "bookingplatformphoto",
  "guestphoto", "dinerphoto", "bloggerphoto",
  "developerphoto", "architectphoto",
  "sellerphoto", "portalphoto", "deliveryphoto",
  "virtualhost", "digitalhost", "virtualstylist",
  "digitalstylist", "host", "stylist",
  "digitallysimulated", "simulatedimage",
  "cgirender", "cgirendered",
] as const;
const CAPTION_JSON_KEYS = new Set<string>(
  CAPTION_JSON_KEY_TOKENS);
const ATTRIBUTION_JSON_KEYS = new Set<string>(
  ATTRIBUTION_JSON_KEY_TOKENS);
/* JSON key CLASS (QA bb66961 B visual_caption /
   attribution_line / nested objects leak): a key is
   caption/attribution-like by its WORDS, whatever
   compound spelling carries them -- visual_caption,
   visualCaption, visualcaption, attribution_line,
   provider_name, image_source, media.attribution.
   line, caption.text -- not by exact-key list alone.
   Word splitting avoids context/texture false hits;
   glued compounds match by their head substring.
   Single source: SQL generator emits the same word
   lists + head patterns for json_walk. */
export const CAPTION_JSON_KEY_WORDS = [
  "caption", "copy", "text", "body", "description",
  "alt", "overlay", "hook", "script", "voiceover",
  "narration", "subtitle", "subtitles", "headline",
  "title", "label", "content", "message", "summary",
  "onscreen",
  /* Loop24 default-deny JSON: note/meta/media-shaped
     keys carry caption text wherever they nest. */
  "note", "notes", "comment", "remark", "info",
  "details", "meta", "metadata", "media", "image",
  "photo", "visual", "artwork", "file", "asset",
  "post", "social",
] as const;
export const ATTRIBUTION_JSON_KEY_WORDS = [
  "attribution", "credit", "credits", "source",
  "provider", "courtesy", "provenance", "origin",
  "vendor", "supplier", "generator", "model", "tool",
  "platform", "app", "originator", "licence",
  "license", "permission", "copyright", "thanks",
  "procurement", "licensor", "licensee", "contributor",
  "freelancer", "commission", "sourcing", "provision",
  "rights", "archive", "library", "agency", "freelance",
  /* Loop24 default-deny JSON attribution keys. */
  "partner", "creator", "artist", "photographer",
  "videographer", "ownership", "holder", "engine",
  "renderer", "software", "acquisition", "fulfilment",
  "fulfillment", "provisioning", "repost", "shoutout",
  "contractor", "subcontractor", "sponsor", "affiliate",
  "influencer", "ambassador", "generation", "creation",
  "disclosure", "usage", "download", "upload",
  /* Loop26 external/AI cue JSON key words. */
  "publicity", "collateral", "community",
  "illustrative", "placeholder", "reference",
  "anonymous", "unnamed", "unattributed", "cgi",
  "generative", "virtual", "neural", "avatar",
  "guest", "press", "external", "unknown",
  /* Loop27 JSON key words. */
  "handout", "illustration", "presenter",
  "spokesperson", "web", "internet", "reposted",
  "temporary",
  /* Loop28 JSON key words. */
  "manufacturer", "tourism", "booking", "diner",
  "blogger", "architect", "seller", "portal",
  "delivery", "developer", "venue",
  "client", "selfie", "host",
  "stylist", "simulated", "render",
] as const;
const CAPTION_KEY_WORD_SET = new Set<string>(
  CAPTION_JSON_KEY_WORDS);
const ATTRIBUTION_KEY_WORD_SET = new Set<string>(
  ATTRIBUTION_JSON_KEY_WORDS);
export function jsonKeyClass(key: string): {
  caption: boolean; attribution: boolean;
} {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const canonical = words.join("");
  return {
    caption: CAPTION_JSON_KEYS.has(canonical)
      || words.some((w) => CAPTION_KEY_WORD_SET.has(w))
      || /(?:caption|voiceover|subtitle|headline|overlay)/
        .test(canonical),
    attribution: ATTRIBUTION_JSON_KEYS.has(canonical)
      || words.some((w) => ATTRIBUTION_KEY_WORD_SET.has(w))
      || /(?:attribution|credit|provider|courtesy|provenance|external|presskit|brandpartner|marketingasset|agencyimage|thirdparty|stocklibrary|commercialuse|hiredfrom|picturebank|imagebank|stockarchive|stockbank|wireservice|licensedimagery|freelancephotographer|contractphotographer|licence|license|permission|copyright|thanksto|handedover|madeavailable|procurement|licensor|licensee|contributor|freelancer|commission|sourcing|provision|creativecommons|publicdomain|rightsholder|usagerights|partner|creator|artist|photographer|videographer|ownership|engine|renderer|software|acquisition|fulfilment|fulfillment|provisioning|repost|contractor|sponsor|affiliate|influencer|ambassador|generation|creation|disclosure|publicity|collateral|community|illustrative|placeholder|reference|anonymous|unnamed|unattributed|cgi|generative|virtual|neural|avatar|digitalhuman|softwareavatar|neuralmodel|prkit|nocredit|notour|thankyou|hattip|guest|handout|illustration|presenter|spokesperson|communitymember|suppliedvenue|provideddeveloper|repostedguest|guestrepost|noattribution|withoutattribution|temporaryplaceholder|notactual|virtualpresenter|digitalpresenter|virtualspokesperson|digitalspokesperson|foundationmodel|generativefill|generativeexpand|webimage|webphoto|websourced|internetimage|manufacturer|tourismboard|bookingplatform|diner|blogger|architect|seller|portal|delivery|clientselfie|guestselfie|virtualhost|digitalhost|virtualstylist|digitalstylist|digitallysimulated|simulatedimage|cgirender)/
        .test(canonical)
      || /(?:generated|created|made|produced|rendered|shot|provided|supplied|sourced|photographed|captured|taken|filmed|recorded|procured|syndicated|distributed|borrowed|purchased|bought|rented|leased|loaned|engaged|booked|given|granted|released|issued|contributed|submitted|donated|gifted|contracted|outsourced|visual|image|photo|media|artwork|photography|imagery|content)by$/
        .test(canonical)
      || /(?:image|photo|visual|media|content|picture|artwork|photography|imagery)source$/
        .test(canonical),
  };
}
const JSON_STOCK_KEY_HEAD =
  /(partner|vendor|supplier|origin|provenance|ownership|holder|licensor|contractor|subcontractor|sponsor|affiliate|influencer|ambassador|repostedguest|guestrepost|repost|acquisition|provisioning|fulfilment|fulfillment|rights|contributor|external|press|asset|courtesy|publicity|collateral|community|illustrative|placeholder|reference|anonymous|unnamed|unattributed|unknown|thanks|thankyou|hattip|shoutout|prkit|nocredit|notour|guest|handout|illustration|communitymember|suppliedvenue|provideddeveloper|noattribution|withoutattribution|temporaryplaceholder|notactual|web(?=$|image|photo|photograph|picture|media|visual|content|artwork|sourced|source)|internet(?=$|image|photo|media|visual|sourced|source)|developer(?=$|photo|image|provided|supplied)|venue(?=$|photo|image|supplied|provided)|manufacturer|tourismboard|touristboard|bookingplatform|diner|blogger|architect|seller|portal|delivery|client(?=$|selfie|photo|image|supplied|provided|submitted)|customer(?=$|selfie|photo|image)|visitor(?=$|photo|image|selfie)|courier)/;
/* Loop26 AI-cue JSON key head: the key is the AI
   disclosure slot (neuralModel: Velmora is ai,
   never owner). Bare avatar excluded. */
const JSON_AI_KEY_HEAD =
  /(cgi|neuralmodel|neuralnetwork|softwareavatar|digitalhuman|virtualavatar|virtualhuman|virtualpresenter|digitalpresenter|virtualspokesperson|digitalspokesperson|foundationmodel|generativefill|generativeexpand|presenter|spokesperson|virtualhost|digitalhost|virtualstylist|digitalstylist|digitallysimulated|simulatedimage|cgirender|host(?=$|virtual|digital|simulated)|stylist(?=$|virtual|digital|simulated)|generative|neural)/;
const JSON_AI_KEY_PHRASE: Record<string, string> = {
  cgi: "cgi", neuralmodel: "neural model",
  neuralnetwork: "neural network",
  softwareavatar: "software avatar",
  digitalhuman: "digital human",
  virtualavatar: "virtual avatar",
  virtualhuman: "virtual human",
  generative: "generative", neural: "neural",
  virtualpresenter: "virtual presenter",
  digitalpresenter: "digital presenter",
  virtualspokesperson: "virtual spokesperson",
  digitalspokesperson: "digital spokesperson",
  foundationmodel: "foundation model",
  generativefill: "generative fill",
  generativeexpand: "generative expand",
  presenter: "presenter", spokesperson: "spokesperson",
  virtualhost: "virtual host", digitalhost: "digital host",
  virtualstylist: "virtual stylist",
  digitalstylist: "digital stylist",
  digitallysimulated: "digitally simulated",
  simulatedimage: "simulated image",
  cgirender: "cgi render", host: "host",
  stylist: "stylist",
};
const JSON_STOCK_KEY_PHRASE: Record<string, string> = {
  notour: "not our photo", prkit: "pr kit",
  nocredit: "no credit", thankyou: "thank you",
  hattip: "hat tip", handout: "handout",
  illustration: "illustration",
  communitymember: "community member",
  suppliedvenue: "supplied venue",
  provideddeveloper: "provided developer",
  repostedguest: "reposted guest",
  guestrepost: "guest repost",
  noattribution: "no attribution",
  withoutattribution: "without attribution",
  temporaryplaceholder: "temporary placeholder",
  notactual: "not actual", web: "web",
  internet: "internet", developer: "developer",
  venue: "venue", manufacturer: "manufacturer",
  tourismboard: "tourism board",
  touristboard: "tourist board",
  bookingplatform: "booking platform",
  diner: "diner", blogger: "blogger",
  architect: "architect", seller: "seller",
  portal: "portal", delivery: "delivery",
  client: "client", customer: "customer",
  visitor: "visitor", courier: "courier",
};
/* Loop26 scrub: string values under cue keys are
   provenance evidence, blanked on scrub exactly
   as a caption label line. Generic asset/origin/
   vendor heads excluded (asset URLs stay). */
const JSON_CUE_SCRUB_KEY_HEAD =
  /(partner|supplier|vendor|contributor|external|press|courtesy|publicity|community|collateral|illustrative|placeholder|reference|anonymous|unnamed|unattributed|thanks|thankyou|hattip|shoutout|prkit|nocredit|notour|guest|handout|illustration|communitymember|suppliedvenue|provideddeveloper|repostedguest|guestrepost|noattribution|withoutattribution|temporaryplaceholder|notactual|web(?=$|image|photo|photograph|picture|media|visual|content|artwork|sourced|source)|internet(?=$|image|photo|media|visual|sourced|source)|developer(?=$|photo|image|provided|supplied)|venue(?=$|photo|image|supplied|provided)|manufacturer|tourismboard|touristboard|bookingplatform|diner|blogger|architect|seller|portal|delivery|client(?=$|selfie|photo|image|supplied|provided|submitted)|customer(?=$|selfie|photo|image)|visitor(?=$|photo|image|selfie)|courier|cgi|neuralmodel|neuralnetwork|softwareavatar|digitalhuman|virtualavatar|virtualhuman|virtualpresenter|digitalpresenter|virtualspokesperson|digitalspokesperson|foundationmodel|generativefill|generativeexpand|presenter|spokesperson|virtualhost|digitalhost|virtualstylist|digitalstylist|digitallysimulated|simulatedimage|cgirender|host(?=$|virtual|digital|simulated)|stylist(?=$|virtual|digital|simulated)|generative|neural)/;
function jsonStringsFromJson(
  value: unknown, kind: "caption" | "attribution",
  out: string[], inside = false, stockHead = "",
  aiHead = "",
): void {
  if (typeof value === "string") {
    if (inside && value.trim()) {
      /* Stock-key JSON value (loop24 partner: Velmora):
         the key is the provenance slot, exactly as a
         Partner: Velmora caption line -- stock, never
         bare unknown-provider ai. SQL json_walk carries
         the same stock-attribution flag. */
      const v = value.trim();
      const head = kind === "attribution"
        ? (aiHead || stockHead) : "";
      const phrase = aiHead
        ? (JSON_AI_KEY_PHRASE[aiHead] ?? aiHead)
        : (JSON_STOCK_KEY_PHRASE[stockHead] ?? stockHead);
      out.push(head
        && !new RegExp(`^${phrase}\\b`, "i").test(v)
        ? `${phrase}: ${v}` : v);
      /* Double-encoded JSON caption/attribution string:
         recurse into it exactly as a nested document. */
      const trimmed = value.trim();
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try {
          const parsed = JSON.parse(trimmed) as unknown;
          if (parsed && typeof parsed === "object")
            jsonStringsFromJson(parsed, kind, out, false, stockHead, aiHead);
        } catch { /* plain string */ }
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value)
      jsonStringsFromJson(item, kind, out, inside, stockHead, aiHead);
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, item] of Object.entries(
    value as Record<string, unknown>)) {
    const glued = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .toLowerCase().replace(/[^a-z]+/g, "");
    jsonStringsFromJson(item, kind, out,
      inside || jsonKeyClass(key)[kind],
      stockHead || (JSON_STOCK_KEY_HEAD.test(glued)
        ? glued.match(JSON_STOCK_KEY_HEAD)![1]! : ""),
      aiHead || (JSON_AI_KEY_HEAD.test(glued)
        ? glued.match(JSON_AI_KEY_HEAD)![1]! : ""));
  }
}
function captionStringsFromJson(value: unknown, out: string[]): void {
  jsonStringsFromJson(value, "caption", out);
}
export function attributionTextFromContent(
  content: string): string {
  try {
    const parsed = JSON.parse(content) as unknown;
    if (parsed && typeof parsed === "object") {
      const out: string[] = [];
      jsonStringsFromJson(parsed, "attribution", out);
      return out.join("\n");
    }
  } catch { /* plain-text caption */ }
  return "";
}
export function captionTextFromContent(content: string): string {
  try {
    const parsed = JSON.parse(content) as unknown;
    if (parsed && typeof parsed === "object") {
      const out: string[] = [];
      captionStringsFromJson(parsed, out);
      return out.join("\n");
    }
  } catch { /* plain-text caption */ }
  return content.replace(/\r\n?/g, "\n").trim();
}

/* Legacy label-line variants: the label may sit mid-caption, use
   dash/bullet/colon/comma separators, carry trailing hashtags,
   any case, CRLF, NBSP/narrow spaces, zero-width marks, a
   leading emoji/quote/paren/bracket wrapper, or a parenthesised
   attribution. It must be a LABEL LINE, never a sentence
   mentioning sample imagery ("Sample imagery is never used
   here", "Stock photo credits go to…", "Sample imagery · Jane
   Doe is our photographer"): after the label there must be
   end-of-line or a short attribution tail with no sentence
   verb/pronoun. Owner/brand label lines are recognised only to
   STRIP them; they never derive provenance from caption text. */
function normalizeLabelLine(line: string): string {
  return line
    .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, " ")
    .replace(/[\u200b\u200c\u200d\ufeff]/g, "");
}
const LABEL_PREFIX = String.raw`^[ \t]*(?:[-•*–—][ \t]*)?(?:[\p{Extended_Pictographic}\uFE0F\u200D]+[ \t]*)?["'“”‘’(\[{«]?[ \t]*`;
const STOCK_LABEL_LINE = new RegExp(
  LABEL_PREFIX
  + String.raw`(?:sample imagery|stock photo|licensed stock)(?:${LABEL_SEPARATOR}|[ \t]+)?(.*?)[ \t]*["'“”‘’)\]}»]?[ \t]*$`, "iu");
const OWNER_LABEL_LINE = new RegExp(
  LABEL_PREFIX + String.raw`(your photo|owner photo|brand photo)[ \t]*[.!]?[ \t]*["'“”‘’)\]}»]?[ \t]*$`, "iu");
/* AI caption label shapes (QA de6323e B): "Made with GenAI",
   "GenAI-generated", provider labels ("Created with
   Midjourney", "DALL-E generated image", bare "Midjourney")
   derived none/stock. Structural: generation verb +
   with/by/using + AI/provider, AI/provider + generated/
   image/photo, or a bare provider/AI label line. Negated
   sentence mentions ("never use AI-generated images") are
   not labels and derive nothing (guard in hasAiCaptionLabel).
   OLD PATH DISABLED: ai/genai image label spellings only. */
/* QA 9f40ddd B caption parity (13/19 failed): Claude /
   Llama / Mistral / DeepSeek / Qwen / SD3.5 / digitally-
   generated, version suffixes (Claude 3.5 Sonnet, Llama 3.1,
   Imagen 4, Flux Pro, Nano Banana), verb/prep variants
   (rendered/crafted with|by|using|via|through|on|in) and
   media-head variants (visual/art/illustration created
   using X) derive ai exactly like the structural field.
   Bare corporate names (google/microsoft/adobe/meta/
   alibaba/amazon) never label alone -- only model
   compounds do. OLD PATH DISABLED: ee2c703 model list. */
/* Caption label pattern GENERATED from the single-source
   canonical tokens (QA 4b9b08a B caption 27/39): every
   provider token matches glued (NightCafe, DreamStudio,
   ImageFX), longest first so compounds win; spaced/
   hyphenated forms (Night Cafe, Google Flow, Meta Movie
   Gen, SD3.5) ride in the rich variants list below. The
   SQL generator emits both, so caption parity cannot
   drift from structured parity again.
   OLD PATH DISABLED: hand-maintained caption provider
   list missing NightCafe/Craiyon/Whisk/ImageFX/... and
   Recraft/Krea/Magnific/Replicate/Fal bare labels. */
export const GENAI_PROVIDER_LABEL_VARIANTS = [
  String.raw`(?:artificial intelligence|a\.i\.|gen[- —–]+ai|neural(?:[- ](?:generated|created|made|rendered))?|machine[- ]made|genai|gen ai|generative ai|ai|openai|chatgpt|gpt[- ]?4o|gpt[- ]?image(?:[- ]?1)?|gpt[- ]?[45](?:\.\d)?|midjourney(?: v\d+(?:\.\d)?)?|dall[-·. ]?e(?: \d)?|(?:adobe )?firefly|stable diffusion(?: (?:xl|3(?:\.5)?(?: (?:large|medium|turbo))?|2\.1))?|sdxl|sd ?3(?:\.5)?(?: (?:large|medium|turbo))?|ideogram(?: \d(?:\.\d)?)?|flux(?: \d(?:\.\d)?)?(?: (?:pro|dev|schnell))?|imagen(?: \d)?|leonardo(?: ai| phoenix)?|runway(?: gen[- ]?\d)?|sora(?: \d)?|veo(?: \d)?|pika|kling(?: ai)?|hailuo(?: ai)?|luma(?: labs)?|dream machine|nano banana|(?:google )?gemini(?: \d(?:\.\d)?)?(?: (?:pro|flash|ultra))?|(?:microsoft |bing )?copilot|grok(?:[- ]?\d)?|(?:anthropic )?claude(?: \d(?:\.\d)?)?(?: (?:sonnet|haiku|opus))?|(?:meta )?llama(?: \d(?:\.\d)?)?|meta ai|mistral(?: ai| large| medium| small)?|mixtral|deepseek(?:[- ]?(?:v\d|r\d|chat|coder))?|(?:alibaba )?qwen(?:\d(?:\.\d)?)?(?:[- ]?(?:vl|max|plus|turbo))?|gemma|seedream|hunyuan|cogview|amazon nova|bedrock|galaxy ai|apple intelligence|synthetic|(?:machine|computer|digitally|algorithmically|neural)[- ](?:generated|created|made|rendered)|higgsfield(?: ai)?|wan(?: ?\d(?:\.\d)?)?|kandinsky(?: ?\d(?:\.\d)?)?|meta imagine|imagine|seedance(?: ?\d(?:\.\d)?)?|pixverse|vidu|cogvideox?|mochi(?: ?\d)?|ltx(?: video)?|skyreels|ernie(?: bot| vilg)?|aurora|morph(?: studio)?|viggle|hedra)`,
  String.raw`night[- ]?cafe(?: studio)?|craiyon|artbreeder|deep[- ]?ai|starry[- ]?ai|tensor[- ]?art(?: ai)?|sea[- ]?art(?: ai)?|dream[- ]?studio|google flow|google whisk|whisk|image[- ]?fx|meta movie gen|movie gen|playground ai|lexica|blue[- ]?willow|wombo(?: dream)?|get[- ]?img(?: ai)?|imagine art|art[- ]?guru|deep[- ]?dream(?: generator)?|fotor ai|pixlr ai|canva ai|canva magic|magic studio|picsart ai|recraft(?: ai)?|krea(?: ai)?|magnific|replicate|fal(?: ai)?|black forest labs|bing image creator|microsoft designer|magic media|stability ai|runway ml|runway aleph|hugging face|workers ai|nvidia ai|bytedance seedream|sber kandinsky|meta[- ]imagine|nano[- ]banana|stable[- ]diffusion(?: (?:xl|3(?:\.5)?(?: (?:large|medium|turbo))?|2\.1))?`,
  String.raw`(?:dreamina|jimeng|synthesia|heygen|picsart|fotor|pixlr)(?: ai)?|adobe express|canva dream lab|dream lab|microsoft image creator|d[-·. ]id|didai`,
  /* QA 9270369 B novel providers, spaced/hyphenated
     forms (Novel AI, Civit AI, Open Art, Photo Room,
     Comfy UI, Z-Image, Open Sora) + Luma Ray family. */
  String.raw`novel[- ]?ai|civit[- ]?ai|open[- ]?art(?: ai)?|photo[- ]?room|kaiber|descript|pictory|comfy[- ]?ui|fooocus|z[- ]?image|open[- ]?sora|luma(?: labs)? ray|ray \d(?:\.\d)?`,
  /* QA 5c718e5 B novel providers, spaced/hyphenated
     forms (Cap Cut, In Video, Face App, Eleven Labs,
     Lets Enhance, Pixel Cut, Opus Clip, Steve AI,
     Hour One, Deep Brain, Photo Leap, Luma Dream
     Machine, Kling Elements, Vidu Q2, CogVideoX-5B). */
  String.raw`cap[- ]?cut(?: ai)?|remini(?: ai)?|in[- ]?video(?: ai)?|face[- ]?app|prisma(?: ai)?|tavus|colossyan|elai|fliki|veed(?:\.io)?|facetune(?: ai)?|air[- ]?brush(?: ai)?|luminar(?: neo)?|skylum|topaz(?: ai| labs)?|gigapixel(?: ai)?|upscayl|eleven[- ]?labs(?: ai)?|suno(?: ai)?|udio|meshy|tripo(?: ai)?|freepik(?: ai| mystic)?|mystic|reve(?: image)?|hi[- ]?dream|akool|creatify|arcads|opus[- ]?clip|submagic|captions ai|lets[- ]?enhance|pixel[- ]?cut|claid(?: ai)?|pebblely|flair ai|booth ai|mokker|oxolo|steve ai|hour one|deep[- ]?brain(?: ai)?|rephrase(?: ai)?|you[- ]?cam(?: perfect)?|perfect ?365|photo[- ]?director|photo[- ]?leap(?: ai)?|motion[- ]?leap|video[- ]?leap|epik|meitu|lumen ?5|filmora|power[- ]?director|dupdub|murf(?: ai)?|play[- ]?ht|play ai|resemble(?: ai)?|well[- ]?said|lovo(?: ai)?|voicemod|kits ai|cartesia|hume ai|mubert|soundraw|aiva|boomy|stable audio|music[- ]?gen|audio[- ]?craft|riffusion|beatoven(?: ai)?|soundful|rodin|hyper ?3d|kaedim|sloyd|masterpiece x|alpha ?3d|luma genie|removal ai|cutout pro|cleanup pictures|watermark remover|remove bg|jasper ai|copy ai|writesonic|designs ai|gamma ai|beautiful ai|chroma|qwen image|hunyuan image|step ?1x|omnigen|janus pro|luma dream machine|dream machine|kling elements|vidu q\d|cogvideox[- ]?\d+[a-z]?`,
  /* QA 03b9af0 B spaced model families: Stable Video
     Diffusion / Gen-3 Alpha / Grok Imagine / DomoAI. */
  String.raw`stable[- ]?(?:video[- ]?)?diffusion|stable[- ]?cascade|gen[- ]?\d+(?:[- ]?(?:alpha|beta|turbo))?|runway gen[- ]?\d+(?:[- ]?(?:alpha|beta|turbo))?|grok imagine|domo[- ]?ai|flux kontext|qwen image edit|seed[- ]?edit|nano banana pro`,
  /* Loop27 B presenter/foundation/generative-fill
     spaced disclosure forms. */
  String.raw`(?:virtual|digital)[- ](?:presenter|spokesperson|host|stylist)|foundation[- ]models?|generative[- ](?:fill|expand|model)`,
  /* QA 7178401 B text-to-image disclosure: prompt/text/
     image-to-media generation shape is itself the AI
     disclosure, bare, generated, or with a model/tool
     tail -- never owner/stock. */
  String.raw`(?:text|prompt|image|txt|img)[-_. —–]?(?:to|2)[-_. —–]?(?:image|video|img|vid)(?:[-_. —–](?:model|tool|platform|app|generator|prompt|generated|image|photo|photograph|video))?|txt2img|img2img|diffusion(?:[-_. —–](?:model|image|photo|photograph|art|media|generated|generator))?|synthetic[-_. —–]photographs?|prompt[-_. —–]+(?:generated|based|driven)(?:[-_. —–]+(?:image|photo|photograph|art|media|visual|artwork))?|(?:generated|created|made)[-_. —–](?:from|with|using)[-_. —–](?:a[-_. —–])?prompt`,
] as const;
/* Glued AI-source bare caption (QA 72fe152 B 40/46):
   AIgenerated / GenAIimage / generatedbyAI /
   machinegenerated are AI-source canonical tokens, so
   they ride in the caption label exactly like provider
   tokens (minus caption-ambiguous "did"). */
const GENAI_CANONICAL_LABEL = [...new Set([
  ...GENAI_PROVIDER_CANONICAL_TOKENS,
  ...AI_SOURCE_CANONICAL_TOKENS,
])].filter((token) =>
  !(GENAI_CAPTION_AMBIGUOUS_TOKENS as readonly string[])
    .includes(token)
  /* Loop28 host/simulated glued tokens are AI-cue
     disclosure, not provider labels; excluding them
     here keeps the SQL caption regex under the
     Postgres ARE memory limit (0091). */
  && ![ "virtualhost", "digitalhost",
    "virtualstylist", "digitalstylist",
    "digitallysimulated", "simulatedimage",
    "cgirender", "cgirendered",
    "virtualpresenter", "digitalpresenter",
    "virtualspokesperson", "digitalspokesperson",
    "foundationmodel", "generativefill",
    "generativeexpand"].includes(token))
  .sort((a, b) => b.length - a.length)
  .join("|");
const AI_PROVIDER_LABEL = String.raw`(?:${GENAI_PROVIDER_LABEL_VARIANTS.join("|")}|${GENAI_CANONICAL_LABEL})${GENAI_PROVIDER_VERSION_SUFFIX}`;
/* Structural unknown-provider caption shapes (QA 75a6f1d
   B caption 90/123): a generation verb governing an
   unknown provider token on a LABEL LINE is ai whatever
   the provider is called -- "Generated with Zynth",
   "Created by Zynth", "Image rendered by Zynth",
   "Zynth-generated image", "Provider: Zynth", "Via
   Zynth". Made/crafted take tool prepositions only, so
   "Made by Maria" / "Photo by Jane Doe" person credits
   derive nothing; hand/home/custom-made never matches.
   OLD PATH DISABLED: known-provider caption list only. */
const AI_UNKNOWN_PROVIDER = String.raw`(?!(?:love|care|passion|pride|our|us|me|the|a|an|fresh|local|natural|seasonal|traditional|hand|canvas|site|malta|gozo)\b)[\p{L}][\p{L}\p{N}.-]*(?: [\p{L}][\p{L}\p{N}.-]*){0,2}(?: \d+(?:\.\d+)?)?`;
const AI_STRUCTURAL_LABEL = String.raw`(?:(?:generated|rendered|created|synthesised|synthesized) (?:with|by|using|via|through|on|in) ${AI_UNKNOWN_PROVIDER}|(?:made|crafted|produced|designed|illustrated|drawn|painted|composed|built|developed) (?:with|using|via|through|on|in) ${AI_UNKNOWN_PROVIDER}|(?!hand[- ]|home[- ]|custom[- ]|tailor[- ]|self[- ]|user[- ]|owner[- ]|human[- ]|freshly |newly )${AI_UNKNOWN_PROVIDER}[- ](?:generated|rendered|created|made|produced|crafted|designed|illustrated|drawn|painted|composed|built|developed|authored|synthesised|synthesized)(?: (?:image|photo|artwork|visual|media|art|illustration|render|picture|graphic|avatar|video|clip|reel|imagery|photography|design|creative|content|post))?|${AI_UNKNOWN_PROVIDER} (?:visual|visuals|artwork|imagery|photography|design|creative|content|post|reel|clip|video|avatar|illustration|graphic|render)|provider${LABEL_SEPARATOR}${AI_UNKNOWN_PROVIDER}|${AI_UNKNOWN_PROVIDER} ai(?: (?:image|photo|artwork|visual|media|art|illustration|render|editor|video|clip|avatar))?|ai ${AI_UNKNOWN_PROVIDER}(?: (?:image|photo|artwork|visual|media|art|illustration|render))?|(?:via|using|from) ${AI_UNKNOWN_PROVIDER}|(?:image|photo|photograph|photographs|artwork|visual|media|art|illustration|render|picture|pictures|graphic|photography|imagery|visuals) (?:generated|rendered|created|made|produced|synthesised|synthesized) (?:with|by|using|via|through|on|in) ${AI_UNKNOWN_PROVIDER}|this (?:image|photo|photograph|artwork|visual|media|photography|imagery|picture) (?:was|is) (?:generated|rendered|created|made|produced|synthesised|synthesized) (?:with|by|using|via|through|on|in) ${AI_UNKNOWN_PROVIDER})`;
const AI_GENERATION_VERB = String.raw`(?:made|created|generated|produced|designed|rendered|crafted|illustrated|drawn|painted|composed|built|synthesised|synthesized|developed|authored)`;
const AI_GENERATION_PREP = String.raw`(?:with|by|using|via|through|on|in)`;
const AI_MEDIA_HEAD = String.raw`(?:image|images|photo|photos|photograph|photographs|artwork|visual|visuals|media|art|illustration|render|picture|pictures|graphic|avatar|video|edit|editor|animation|clip|photography|imagery|design|creative)`;
/* Glued caption shapes (QA 9270369 B glued 71/96):
   AIcrafted (ai+verb token above), HeyGenavatar /
   Synthesiavideo / Picsartedit (provider+media head
   glued), VisualbyFotor (media head+by glued),
   MadeinSynthesia (verb+in glued). The separator is
   absent, not different: every spaced shape below also
   matches glued. */
/* AI disclosure head (QA bb66961 B "AI image — X"
   and "Generative image" -> owner/stock): an AI/
   GenAI/generative/synthetic media head is itself
   the disclosure, bare or with any separator/prep
   tail, whoever the tail names. Sentence mentions
   ("AI image is never used", "generative image of
   a beach") carry no separator/by-tail and derive
   nothing; negation guard above still applies. */
const AI_LABEL_LINE = new RegExp(
  LABEL_PREFIX + String.raw`(?:${AI_DISCLOSURE_HEAD}(?:${LABEL_SEPARATOR}.+?|[ \t]+(?:by|via|from|with)[ \t]+.+?)?|(?:ai|a\.i\.|genai|gen[- ]ai|generative(?: ai)?|synthetic|neural|artificial intelligence|machine[- ]made)(?:${LABEL_SEPARATOR}.+?|[ \t]+(?:by|via|from|with)[ \t]+.+?)?|${AI_STRUCTURAL_LABEL}|(?:(?:${LABEL_CREDIT_HEAD}|generated|image|media|photo|visual|photography|imagery)(?:${LABEL_SEPARATOR}|[ \t]+(?:to|of|by|from|via)[ \t]+))?(?:${AI_GENERATION_VERB} ${AI_GENERATION_PREP} ${AI_PROVIDER_LABEL}|${AI_PROVIDER_LABEL}[- ]?(?:generated|created|made|rendered|crafted|designed|produced|illustrated)(?:[- ]?${AI_MEDIA_HEAD})?|${AI_PROVIDER_LABEL}(?:[- ]?${AI_MEDIA_HEAD})?|(?:made|created|generated|rendered|crafted|produced|designed|synthesised|synthesized)(?:with|by|using|via|through|in|on)${AI_PROVIDER_LABEL}|${AI_MEDIA_HEAD}(?:by|via|using)${AI_PROVIDER_LABEL}|ai[- ]?(?:generated|created|made|crafted|rendered|designed|produced|illustrated|edited|enhanced|upscaled|restored|colorized|coloured|colorised)(?: ${AI_MEDIA_HEAD})?(?: (?:in|with|using|via|through|on|by) (?:${AI_PROVIDER_LABEL}|${AI_UNKNOWN_PROVIDER}))?|generative (?:fill|expand|remove|erase|recolor|recolour|extend|upscale|enhance|edit)(?: (?:in|with|using|via|through|on) (?:${AI_PROVIDER_LABEL}|${AI_UNKNOWN_PROVIDER}))?|(?:edited|enhanced|upscaled|restored|colorized|coloured|colorised) (?:with|using|via|through|in|on) (?:ai|genai|generative ai|${AI_PROVIDER_LABEL})|(?:image|photo|video|avatar|media|art|visual) generator|${AI_UNKNOWN_PROVIDER} generator|generated ${AI_MEDIA_HEAD}|(?:digitally|computer|machine|algorithmically|synthetically)[- ](?:generated|created|made|rendered)(?: ${AI_MEDIA_HEAD})?|(?:generated|created|rendered) digitally(?: ${AI_MEDIA_HEAD})?|(?:via|using|by) ${AI_PROVIDER_LABEL}|${AI_MEDIA_HEAD} (?:via|by|using) ${AI_PROVIDER_LABEL}|${AI_MEDIA_HEAD} ${AI_GENERATION_VERB} ${AI_GENERATION_PREP} ${AI_PROVIDER_LABEL}|this ${AI_MEDIA_HEAD} (?:was|is) ${AI_GENERATION_VERB} ${AI_GENERATION_PREP} ${AI_PROVIDER_LABEL}|ai ${AI_MEDIA_HEAD} (?:by|via|using|with) ${AI_PROVIDER_LABEL}|generated ${AI_MEDIA_HEAD} (?:by|with|via|using) (?:${AI_PROVIDER_LABEL}|${AI_UNKNOWN_PROVIDER})))[ \t]*[.!]?[ \t]*["'“”‘’)\]}»]?[ \t]*$`, "iu");
const AI_NEGATION = new RegExp(
  String.raw`\b(?:never|not|no|without|don'?t|do not)\b[^\n]{0,40}\b(?:ai|a\.i\.|genai|gen[- ]ai|artificial intelligence|neural|machine[- ](?:made|generated)|generated|synthetic|computer[- ]generated|digitally[- ](?:generated|rendered|created|simulated)|rendered|created|virtual|digital|foundation|presenter|spokesperson|generative|cgi|software|neural|host|stylist|simulated|${AI_PROVIDER_LABEL})\b`, "i");
/* Stock-label tail that is itself a GenAI provider
   (QA 4b9b08a B attribution parity): "Sample imagery ·
   NightCafe" / "Licensed stock · Google Flow" is AI
   disclosure, never stock attribution. */
function stockTailIsAiProvider(line: string): boolean {
  const match = normalizeLabelLine(line).match(STOCK_LABEL_LINE);
  if (!match) return false;
  const tail = cleanAttribution(match[1] ?? "");
  if (!tail) return false;
  /* Loop27: AI-cue tail under a stock label (Sample
     imagery · Presenter: virtual / Foundation model /
     Generative fill) is ai, never stock mislabel --
     before legit/person relief, which a presenter
     sentence tail otherwise triggers. */
  if (acquisitionLabelClass(tail)?.kind === "ai"
    && isExplicitAiValue(tail)) return true;
  /* Stock-cue tail (Partner photo / Web image) under a
     stock label stays stock, never unknown-provider ai. */
  if (acquisitionLabelClass(tail)?.kind === "stock")
    return false;
  if (isLegitProviderValue(tail)
    || isPersonCreditName(tail)) return false;
  /* Spaced-AI stock tails (QA 03b9af0 B): "Sample
     imagery · Foo Bar AI" / "· Foo A I" / "· A I
     generated" is AI disclosure, never stock. */
  const tailTokens = tail.toLowerCase()
    .split(/[^a-z0-9]+/).filter(Boolean);
  if (tailTokens.some((token) => token === "ai"
    || token === "genai")
    || tailTokens.some((token, i) => token === "a"
      && tailTokens[i + 1] === "i")) return true;
  return Boolean(new RegExp(String.raw`^${AI_PROVIDER_LABEL}(?: ${AI_MEDIA_HEAD})?[.!]?$`, "i")
      .test(tail) || isUnknownProviderShape(tail, "attribution")
      || labelledProviderIndicatesAi(tail));
}
function hasAiCaptionLabel(caption: string): boolean {
  return splitLines(caption).some((line) => {
    const normalized = normalizeLabelLine(line);
    if (AI_NEGATION.test(normalized)) return false;
    /* Legit provider relief: "Made with Photoshop" /
       bare "Lightroom" / "Source: WhatsApp" is editing /
       storage / messaging, never an AI label, and is
       not stripped. Explicit AI context still labels. */
    const acquisition = acquisitionLabelClass(normalized.trim());
    if (acquisition) return acquisition.kind === "ai";
    if (isGenAiDisclosureTail(normalized.trim())) return true;
    if (isLegitProviderValue(normalized.trim())) return false;
    if (labelledReliefLine(normalized.trim())) return false;
    // Owner/brand label lines strip only, never derive ai.
    if (OWNER_LABEL_LINE.test(normalized)) return false;
    return AI_LABEL_LINE.test(normalized)
      || stockTailIsAiProvider(line)
      || labelledProviderIndicatesAi(normalized.trim())
      || isUnknownProviderShape(normalized.trim(), "label");
  });
}
/** Attribution string that itself discloses AI generation:
    bare provider, provider label shape, stock-label tail
    provider, or a provider segment after a separator
    ("AI image · NightCafe", "Jane Doe · Craiyon").
    A photographer name merely containing a provider word
    ("Aurora Smith") never matches: the provider segment
    must stand alone or govern a media head. */
export function attributionIndicatesAi(
  attribution: string | undefined): boolean {
  /* Structured token only; caption phrases never ai. */
  return isExplicitAiValue(attribution);
}
/* Structural media rule (Sazid loop24): default
   labelled stock; owner only explicit user
   upload/replace (proven upload/brand-asset ref);
   AI only explicit generate labelled AI (generated
   source, registry generation provider, or explicit
   AI/synthetic disclosure). Unknown provider /
   acquisition / credit slots are stock, never
   Your photo and never inferred AI. Lexicon
   detectors above still find evidence shapes; this
   layer decides the class structurally. */
/* Explicit-AI structured claim (loop34 Slice B,
   source/provider symmetry): ONE predicate for every
   structured field -- source, provider, claimed
   __mediaSource/media_source, JSON ref keys and the
   setup attribution token -- mirrored token-for-token
   in SQL successor 0095, which
   scripts/genai-media-source-sql.mjs GENERATES from
   the lists below (single source; do not hand-edit
   the migration). OLD PATH DISABLED: persisted record
   read source against AI-source tokens only and
   provider against provider tokens only, so
   source="midjourney" / provider="generated" fell to
   stock/owner in domain/UI/API while SQL (union),
   attribution and the claimed field said ai; and a
   versioned provider ("Midjourney v6", "Flux 1.1
   Pro", "Google Imagen 4") or generate compound
   ("ai-generation", "generated-image") was stock
   everywhere. Caption/attribution PHRASES still
   never count ("Made with Midjourney", "Photo by
   Jane Doe" = stock, loop29): only token compounds
   below decide, an unknown provider name alone is
   stock, negation/human/person/legit shapes relieve. */
export const EXPLICIT_AI_EXACT_EXTRA_TOKENS = [
  "generate", "generation", "generator", "generative",
  "diffusion", "aigeneration", "aigenerator",
  "genaigeneration", "genaigenerator",
  "generatedimage", "generatedphoto", "generatedmedia",
  "generatedvideo", "generatedartwork", "generatedvisual",
  "generatedavatar", "generatedillustration",
  "generatedgraphic", "generatedpicture", "generatedclip",
  "generatedreel", "generatedcontent", "generateddesign",
  "generatedcreative", "generatedart",
  "generativeimage", "generativephoto", "generativemedia",
  "generativevideo", "generativeartwork",
  "generativevisual", "generativeavatar",
  "aigeneratedimage", "aigeneratedphoto",
  "aigeneratedmedia", "aigeneratedvideo",
  "aigeneratedartwork", "genaigenerated",
  "generatedbygenai", "aiimagegenerator",
  "imagegenerator", "videogenerator", "photogenerator",
  "mediagenerator", "artworkgenerator",
] as const;
export const EXPLICIT_AI_STRONG_SIGNAL_TOKENS = [
  "ai", "genai", "generative", "generated",
] as const;
export const EXPLICIT_AI_WEAK_SIGNAL_TOKENS = [
  "synthetic", "diffusion", "generate", "generation",
  "generator",
] as const;
/* Generic context words a provider/generate compound
   may carry (media noun, tier, family word, corporate
   or provenance prefix, prep/article) without changing
   the claim; also the canonical tail vocabulary after
   a provider token ("midjourneyv6", "flux11pro",
   "gemini25flashimage"). */
export const STRUCTURED_AI_GENERIC_TOKENS = [
  "image", "images", "photo", "photos", "photograph",
  "photographs", "picture", "pictures", "visual",
  "visuals", "media", "artwork", "art", "illustration",
  "illustrations", "graphic", "graphics", "avatar",
  "video", "videos", "clip", "clips", "reel", "reels",
  "render", "renders", "design", "creative", "content",
  "post", "posts", "snapshot", "snapshots",
  "pic", "pics", "img", "imgs", "thumbnail", "thumb",
  "banner", "cover", "hero", "portrait", "landscape",
  "profile", "product", "products", "menu",
  "listing", "listings", "footage", "still", "stills",
  "shot",
  "shots", "animation", "animations", "model", "models",
  "tool", "tools", "platform", "app", "application",
  "service", "services", "engine", "provider",
  "providers", "software", "system", "api", "sdk",
  "cloud", "online", "web", "studio", "host", "stylist",
  "presenter", "spokesperson", "creator", "edit",
  "editor", "editing", "express", "elements", "ray",
  "phoenix", "labs", "lab", "gen", "imagine", "gpt",
  "sonnet", "haiku", "opus", "flash", "ultra", "pro",
  "turbo", "max", "plus", "lite", "mini", "dev",
  "schnell", "large", "medium", "small", "xl", "hd",
  "alpha", "beta", "preview", "experimental",
  "standard", "quality", "speed", "motion", "omni",
  "character", "reference", "multi", "dop", "version",
  "v", "4k", "2k", "google", "microsoft", "adobe",
  "meta", "amazon", "apple", "alibaba", "bytedance",
  "nvidia", "cloudflare", "stability", "black",
  "forest", "open", "uploaded", "upload", "uploads",
  "owner", "brand", "stock", "licensed", "sample",
  "template", "composite", "placeholder", "manual",
  "library", "asset", "assets", "file", "files",
  "source", "origin", "provenance", "credit",
  "attribution", "by", "with", "using", "via",
  "through", "on", "in", "from", "for", "of", "the",
  "a", "an", "to", "and", "or", "at", "as", "ai",
  "genai", "generative", "generated", "generation",
  "generator", "generate", "synthetic", "diffusion",
  /* Provider domain/company shapes ("midjourney.com",
     "https://replicate.com", "Midjourney, Inc.") and
     based/powered compounds ("diffusion-based"). */
  "com", "io", "net", "org", "co", "https", "http",
  "www", "inc", "ltd", "llc", "corp", "company",
  "technologies", "based", "powered", "driven",
  "enabled", "assisted",
] as const;
/* Canonical prefixes that may precede the claim
   ("googleimagen4", "stockmidjourney",
   "uploadedmidjourney", "photogenerated"). */
export const STRUCTURED_AI_PREFIX_TOKENS = [
  "google", "microsoft", "adobe", "meta", "amazon",
  "apple", "alibaba", "bytedance", "nvidia",
  "cloudflare", "stability", "blackforest", "open",
  "stock", "licensedstock", "sample", "uploaded",
  "upload", "owner", "brand", "brandasset", "manual",
  "library", "template", "composite", "placeholder",
  "ai", "genai", "generative", "generated", "image",
  "photo", "media", "video", "artwork", "visual",
  "picture", "graphic", "avatar", "illustration",
  "render", "content", "design", "creative",
  "provider", "model", "tool", "platform", "app",
  "service", "engine", "software", "system", "source",
  "origin", "file", "asset",
] as const;
export const STRUCTURED_AI_NEGATION_TOKENS = [
  "not", "no", "non", "never", "without", "none",
  "isn", "dont", "don", "cant",
] as const;
export const STRUCTURED_AI_HUMAN_TOKENS = [
  "human", "user", "owner", "hand", "home", "custom",
  "self", "tailor", "man", "woman", "community",
  "customer", "member", "team", "staff",
] as const;
export const STRUCTURED_AI_HUMAN_VERB_TOKENS = [
  "generated", "created", "made", "rendered",
  "produced", "crafted", "designed", "illustrated",
  "drawn", "painted",
] as const;
export const STRUCTURED_AI_SENTENCE_TOKENS = [
  "we", "our", "your", "this", "that", "these",
  "those", "is", "are", "was", "were", "be", "been",
  "use", "uses", "used", "meet", "shows", "showing",
  "features", "featuring", "here", "there",
] as const;
/* Glued ai-prefix person names ("Aisha", "Aidan")
   are never an AI claim. */
export const STRUCTURED_AI_NAME_GUARD_TOKENS = [
  "aisha", "aidan", "aileen", "aiman", "aishwarya",
  "aisling", "aitana", "aiko", "aimee", "aina", "aira",
  "aisel", "aida", "aidin", "ailee", "ailin", "ailis",
  "aimar", "aimon", "ainara", "ainhoa",
] as const;
const EXPLICIT_AI_UNION = new Set<string>([
  ...AI_SOURCE_CANONICAL_TOKENS,
  ...GENAI_PROVIDER_CANONICAL_TOKENS,
  ...EXPLICIT_AI_EXACT_EXTRA_TOKENS,
]);
const STRUCTURED_AI_GENERIC = new Set<string>(
  STRUCTURED_AI_GENERIC_TOKENS);
const STRUCTURED_AI_VERSION_TOKEN =
  /^(?:v[0-9]+[a-z]?|[0-9]+[a-z]?|[a-z][0-9]+)$/;
/* Canonical tail segmentation: generic words and
   version chunks only ("v6", "61", "11pro",
   "25flashimage", "gen4turbo"). DP over the string;
   SQL mirrors with the same alternation regex. */
function isGenericTail(tail: string): boolean {
  if (!tail) return true;
  const reachable = new Array<boolean>(tail.length + 1)
    .fill(false);
  reachable[0] = true;
  for (let i = 0; i < tail.length; i++) {
    if (!reachable[i]) continue;
    for (const word of STRUCTURED_AI_GENERIC_TOKENS) {
      if (tail.startsWith(word, i))
        reachable[i + word.length] = true;
    }
    const version = tail.slice(i).match(
      /^(?:v[0-9]+[a-z]?|[0-9]+[a-z]?|[a-z][0-9]+)/);
    if (version) reachable[i + version[0].length] = true;
  }
  return reachable[tail.length]!;
}
/* Provider token + generic/version tail, or provider
   + provider/model + tail ("openaigpt4o"). */
function hasProviderTail(canonical: string): boolean {
  for (const token of EXPLICIT_AI_UNION) {
    if (canonical.length <= token.length
      || !canonical.startsWith(token)) continue;
    const rest = canonical.slice(token.length);
    if (isGenericTail(rest)) return true;
    for (const model of EXPLICIT_AI_UNION) {
      if (rest === model) return true;
      if (rest.length > model.length
        && rest.startsWith(model)
        && isGenericTail(rest.slice(model.length)))
        return true;
    }
  }
  return false;
}
export function isExplicitAiValue(
  value: string | undefined): boolean {
  if (typeof value !== "string" || !value.trim())
    return false;
  /* Loop41 B: label strip + hyphen role-phrase
     collapse (ai-generated-by-front-desk-
     manager reads as ai-generated-by-manager). */
  const canonical = collapsedMediaCanonical(value);
  if (!canonical
    || NON_AI_PROVIDER_CANONICAL.has(canonical)
    || (STRUCTURED_AI_NAME_GUARD_TOKENS as readonly string[])
      .includes(canonical)) return false;
  if (EXPLICIT_AI_UNION.has(canonical)) return true;
  /* Loop36 B stock/generated ambiguous-safe: a stock
     token governing a bare generate/creation signal
     with no ai/genai/provider claim is stock, never
     inferred AI (stock-generated-image, generated-
     stock-interior). An explicit ai/genai/provider
     claim still beats stock. */
  if (stockAmbiguousGeneratedValue(value)) return false;
  /* Loop38 B: a third-party actor replace or bare
     third-party generate is stock, never ai
     (partner-replaced-by-ai, creator/platform-
     generated-photo, generated-by-contributor);
     an explicit ai/provider generate keeps ai
     (ai/midjourney-generated-by-partner, loop37),
     and an explicit ai/provider replace is ai
     (replaced-by-provider, provider-replacement-
     image, replace-with-ai-photo). */
  if (thirdPartyStockAiValue(value)) return false;
  /* Loop39 B: unknown named/role actor in actor
     position is stock, never ai, even beside an
     explicit ai/provider word (ai-replaced-by-
     <unknown>, <unknown>-replaced-by-ai, bare
     generated-by-<role>); explicit ai/provider
     generate guard tail stays ai. */
  if (unknownActorStockValue(value)) return false;
  if (replaceClass(value) === "ai") return true;
  const tokens = descriptiveTokens(value);
  const aiFamily = new Set<string>([
    ...EXPLICIT_AI_STRONG_SIGNAL_TOKENS,
    ...EXPLICIT_AI_WEAK_SIGNAL_TOKENS]);
  /* Negation: not/no/non/never/without + AI family,
     AI family + free, glued notai/nonai/aifree. */
  if (tokens.some((token, i) =>
      (STRUCTURED_AI_NEGATION_TOKENS as readonly string[])
        .includes(token)
      && aiFamily.has(tokens[i + 1] ?? ""))
    || tokens.some((token, i) => aiFamily.has(token)
      && tokens[i + 1] === "free")
    || /^(?:not|no|non|never|without)(?:ai|genai|generative|generated|synthetic|diffusion|generation|generator)/.test(canonical)
    || /(?:ai|genai)free$/.test(canonical)) return false;
  const hasUnionToken = tokens.some((token) =>
    EXPLICIT_AI_UNION.has(token));
  const hasAiWord = tokens.some((token) =>
    token === "ai" || token === "genai"
    || token === "generative");
  /* Human/user/owner/hand-made shapes relieve unless
     an AI word or named provider also claims. */
  if (!hasAiWord && !hasUnionToken
    && ((STRUCTURED_AI_HUMAN_TOKENS as readonly string[])
        .includes(tokens[0] ?? "")
      && tokens.some((token) =>
        (STRUCTURED_AI_HUMAN_VERB_TOKENS as readonly string[])
          .includes(token))
      || STRUCTURED_AI_HUMAN_TOKENS.some((human) =>
        STRUCTURED_AI_HUMAN_VERB_TOKENS.some((verb) =>
          canonical.startsWith(human + verb)
          && isGenericTail(
            canonical.slice(human.length + verb.length))))))
    return false;
  /* "Ai Weiwei": ai-first person credit relieves. */
  if (tokens[0] === "ai" && tokens.length > 1
    && tokens.slice(1).every((token) =>
      PERSON_NAME.has(token))) return false;
  const isContextToken = (token: string) =>
    STRUCTURED_AI_GENERIC.has(token)
    || EXPLICIT_AI_UNION.has(token)
    || STRUCTURED_AI_VERSION_TOKEN.test(token);
  const sentence = tokens.some((token) =>
    (STRUCTURED_AI_SENTENCE_TOKENS as readonly string[])
      .includes(token));
  /* Strong generate signal: ai/genai/generative may
     carry a short provider name ("Velmora AI",
     "AI image by Velmora"); generated counts only
     with generic/provider context ("generated image",
     "Midjourney generated"), never a verb phrase
     over an unknown/person tail ("generated by
     Velmora/Maria" = stock, loop29 phrase rule). */
  for (const signal of EXPLICIT_AI_STRONG_SIGNAL_TOKENS) {
    if (!tokens.includes(signal)) continue;
    const others = tokens.filter((token) =>
      token !== signal);
    if (others.every(isContextToken)) return true;
    if (signal !== "generated" && !sentence
      && tokens.length <= 5
      && others.filter((token) =>
        !isContextToken(token)).length <= 2
      /* Person tail relieves ("AI image · Jane Doe"
         attribution = stock, loop30 B); an unknown
         provider name ("Velmora AI") still claims. */
      && others.every((token) =>
        isContextToken(token) || !PERSON_NAME.has(token)))
      return true;
  }
  /* Weak signal needs media/generic context:
     "image generator", "synthetic media",
     "diffusion model" ai; "power generator",
     "synthetic leather", "heat diffusion" stock. */
  for (const signal of EXPLICIT_AI_WEAK_SIGNAL_TOKENS) {
    if (!tokens.includes(signal)) continue;
    const others = tokens.filter((token) =>
      token !== signal);
    if (others.length
      && others.every(isContextToken)) return true;
  }
  /* Named provider with generic context only:
     "Midjourney image", "Google Imagen 4",
     "OpenAI GPT-4o" ai; "Aurora borealis",
     "Imagine dragons", "Made with Midjourney"
     (made is not context) stock. */
  if (hasUnionToken && tokens.every(isContextToken))
    return true;
  /* Glued canonical shapes: provider+tail,
     prefix+claim, ai/genai prefix/suffix compound
     ("velmoraai", "aivelmora", "genaivelmora"). */
  if (hasProviderTail(canonical)) return true;
  for (const prefix of STRUCTURED_AI_PREFIX_TOKENS) {
    if (canonical.length <= prefix.length
      || !canonical.startsWith(prefix)) continue;
    const rest = canonical.slice(prefix.length);
    if (EXPLICIT_AI_UNION.has(rest)
      || hasProviderTail(rest)) return true;
  }
  /* Glued ai/genai compounds are single-token shapes
     only; a separated person name ("Aisha photo")
     never re-glues into a claim. */
  if (tokens.length === 1 && canonical.startsWith("genai")
    && canonical.length >= 8
    && !PERSON_NAME.has(canonical.slice(5))
    && !NON_AI_PROVIDER_CANONICAL.has(canonical.slice(5)))
    return true;
  if (tokens.length === 1 && canonical.startsWith("ai")
    && canonical.length >= 7
    && !PERSON_NAME.has(canonical.slice(2))
    && !NON_AI_PROVIDER_CANONICAL.has(canonical.slice(2)))
    return true;
  for (const suffix of ["genai", "ai"]) {
    if (tokens.length === 1
      && canonical.length >= suffix.length + 3
      && canonical.endsWith(suffix)) {
      const head = canonical.slice(
        0, canonical.length - suffix.length);
      if (!PERSON_NAME.has(head)
        && !NON_AI_PROVIDER_CANONICAL.has(head))
        return true;
    }
  }
  /* Loop36 B descriptive generate compound: the
     same descriptive-tail grammar as upload
     (generated-treatment-image, ai-created-
     treatment-room, generated-by-ai-<descriptive>,
     provider-<descriptive>), mirrored in SQL 0098. */
  return descriptiveAiValue(value);
}
function hasExplicitAiCaptionLabel(caption: string): boolean {
  return splitLines(caption).some((line) => {
    const normalized = normalizeLabelLine(line).trim();
    if (!normalized || AI_NEGATION.test(normalized))
      return false;
    if (acquisitionLabelClass(normalized)?.kind === "stock")
      return stockTailIsAiProvider(normalized);
    if (acquisitionLabelClass(normalized)?.kind === "ai"
      && isExplicitAiValue(normalized)) return true;
    if (stockTailIsAiProvider(normalized)) return true;
    if (labelledReliefLine(normalized)) return false;
    // Sentence mention is not a generate label.
    const words = normalized.split(/\s+/).filter(Boolean);
    if (!normalized.includes(":")
      && (words.length > 5
        || /\b(?:is|are|was|were|never|our|your|we|you|this|that)\b/i
          .test(normalized)))
      return false;
    return isExplicitAiValue(normalized)
      || (hasAiCaptionLabel(normalized)
        && isExplicitAiValue(normalized));
  });
}
const SENTENCE_TAIL = /^(?:is|are|was|were|be|been|never|not|no|credits?|goes|go|we|you|our|your|the|a|an|in|on|for|to|from|with|without|only|always|sometimes|however|but|and)\b/i;
const SENTENCE_WORDS = /\b(?:is|are|was|were|never|not|credits?|goes|we|our|you|your|this|that|however|shows?|showing|features?|featuring|used|using|here|there)\b/i;

function splitLines(caption: string): string[] {
  return (caption ?? "").split(/\r\n|\r|\n/);
}
function basicCleanAttribution(raw: string): string | undefined {
  let cleaned = normalizeLabelLine(raw)
    .replace(/(?:^|\s)#[\w-]+/g, " ")
    .replace(/\s+/g, " ").trim()
    .replace(/^[^\p{L}\p{N}]+/u, "").replace(/[^\p{L}\p{N}]+$/u, "").trim()
    .replace(/^[(["'“”‘’\[{«]+/, "").replace(/["'“”‘’)\]}»]+$/, "").trim();
  // Double label: "Sample imagery · Sample imagery · Jane Doe"
  // (also stock-photo / licensed-stock repeats) collapses to the
  // photographer; one "Licensed stock · Jane" prefix is kept.
  for (;;) {
    const stripped = cleaned.replace(
      /^(?:sample imagery|stock photo)(?:[ \t]*[^\p{L}\p{N}\s]+[ \t]*)+/iu, "").trim();
    if (stripped !== cleaned) { cleaned = stripped; continue; }
    const licensed = cleaned.match(
      /^licensed stock(?:[ \t]*[^\p{L}\p{N}\s]+[ \t]*)+(?:licensed stock|sample imagery|stock photo)(?:[ \t]*[^\p{L}\p{N}\s]+[ \t]*)+/iu);
    if (licensed) {
      cleaned = `Licensed stock · ${cleaned.slice(licensed[0].length)}`.trim();
      continue;
    }
    break;
  }
  cleaned = cleaned.replace(/^[(["'“”‘’\[{«]+/, "")
    .replace(/["'“”‘’)\]}»]+$/, "").trim();
  return cleaned || undefined;
}
/* Stock attribution (loop31 Slice B, SIMPLIFIED):
   source is structured only (explicit upload owner,
   explicit generate ai, else stock; caption never
   decides), and a STOCK attribution is ALWAYS exactly
   "Licensed stock" -- no claim/credit tail, whatever
   caption, credit or head supplied it ("Our photo",
   "Hotel's own image", "Photo by Mario", "Digitally
   created", a legit photographer credit alike). The
   loop30 head grammar is removed: there is no tail
   left to leak a contradictory owner/AI claim under
   the Sample imagery label. SQL 0094 mirrors this. */
export const STOCK_ATTRIBUTION = "Licensed stock";
/** The one stock attribution for display/persistence. */
export function sanitizeStockAttribution(
  _attribution?: string | null): string {
  return STOCK_ATTRIBUTION;
}
function cleanAttribution(raw: string): string | undefined {
  /* Internal caption-tail classification only; never
     a displayed/persisted stock attribution. */
  return basicCleanAttribution(raw);
}
function isAttributionTail(raw: string): boolean {
  const tail = cleanAttribution(raw);
  if (!tail) return true;
  if (tail.length > 90 || SENTENCE_TAIL.test(tail)) return false;
  if (tail.split(/\s+/).length > 8) return false;
  if (SENTENCE_WORDS.test(tail) && !/^(?:photo|taken|captured) by\b/i.test(tail)) return false;
  if (/[.!?]\s+\S/.test(tail) && !/^photo by\b/i.test(tail) && !/\b[A-Z]\.\s/.test(tail)) return false;
  return true;
}
export function stockAttributionFromCaption(
  _caption: string): string | undefined {
  return undefined;
}
/** Owner/brand caption label lines are strip-only: caption text
 *  NEVER creates owner/brand provenance (caption forge). */
export function ownerLabelFromCaption(_caption: string): MediaSource | undefined {
  return undefined;
}
function isLabelLine(line: string): boolean {
  const normalized = normalizeLabelLine(line);
  // Stock label lines always strip (legit relief covers
  // editing/storage tools, not stock attribution labels).
  const stockMatch = normalized.match(STOCK_LABEL_LINE);
  if (stockMatch && isAttributionTail(stockMatch[1] ?? ""))
    return true;
  const acquisition = acquisitionLabelClass(normalized.trim());
  if (acquisition) return acquisition.kind !== "relief";
  if (isLegitProviderValue(normalized.trim())
    && !OWNER_LABEL_LINE.test(normalized)) return false;
  if (labelledReliefLine(normalized.trim())) return false;
  if (OWNER_LABEL_LINE.test(normalized) || AI_LABEL_LINE.test(normalized)
    || labelledProviderIndicatesAi(normalized.trim())
    || stockTailIsAiProvider(line)
    || isUnknownProviderShape(normalized.trim(), "label")) return true;
  const match = normalized.match(STOCK_LABEL_LINE);
  return Boolean(match && isAttributionTail(match[1] ?? ""));
}

export function captionWithoutStockAttribution(
  caption: string): string {
  /* Caption is user copy; not stripped/classified. */
  return caption.trimEnd();
}
export function contentWithoutStockAttribution(
  content: string): string {
  return content;
}
/* ── Record classification ────────────────────────────────────
   The persisted `source` field is the authority when present:
   an owner-uploaded file named "AI generated — salon.jpg" is
   owner media; a generated record named "salon.jpg" is AI.
   Name/id shape is only a legacy fallback for records saved
   before source was carried (AI-generated / Generated by AI /
   emoji / ai image / carousel_ai variants). Unknown source,
   unknown provider, document/other kind: never owner. */
/* Canonical (separator/case-insensitive) source sets: GenAI,
   gen_ai and Gen AI are the same source as gen-ai.
   Loop34 B: explicit upload/brand claims are symmetric
   across source/provider/JSON keys, exactly as AI
   claims. Loop35 B: an explicit upload/brand
   COMPOUND with a media tail is the same claim
   (photo_uploaded / uploaded-image / owner-upload-
   photo / upload_by_owner = owner, brand-uploaded-
   photo / brand-asset-photo = brand), mirrored in
   SQL successor 0096, which the generator builds
   from the EXPLICIT_UPLOAD_* lists below (single
   source; do not hand-edit the migration).
   Bare "manual"/"google-drive"/"owner-photo" is NOT
   an upload claim (else stock), and neither is a
   customer/client/staff (third-party) upload. */
export const OWNER_SOURCE_CANONICAL_TOKENS = [
  "uploaded", "upload", "ownerupload", "userupload",
  "manualupload", "owneruploaded", "useruploaded",
  "manuallyuploaded", "uploadedbyowner",
  "uploadedbyuser", "ownupload", "directupload",
  "fileupload", "mediaupload", "photoupload",
  "imageupload", "videoupload",
] as const;
export const BRAND_SOURCE_CANONICAL_TOKENS = [
  "brandasset", "brandphoto", "brandupload",
  "branduploaded", "brandlibrary",
] as const;
const OWNER_SOURCES = new Set<string>(
  OWNER_SOURCE_CANONICAL_TOKENS);
const BRAND_SOURCES = new Set<string>(
  BRAND_SOURCE_CANONICAL_TOKENS);
/* Explicit upload/brand compound grammar (loop35 B).
   A structured value is an owner/brand claim iff its
   canonical form (separator/case-insensitive, so
   photo_uploaded / uploaded-image / PhotoUploaded /
   photouploaded are one shape) segments WHOLE into
   the vocabulary below and carries an upload signal
   -- or, for brand, a brand head with an asset/
   library/gallery/media tail (brand-asset-photo).
   Any word outside the vocabulary (customer, client,
   staff, guest, vendor, photographer, a person name,
   a stock/provider name, a negation) breaks the
   segmentation, so a third-party or unknown upload
   stays stock, never owner-false. Attribution and
   caption text never use this predicate (loop29/31:
   attribution "uploaded" alone is stock). SQL 0096
   pg_temp.kairo_explicit_upload mirrors this
   token-for-token from these lists. */
export const EXPLICIT_UPLOAD_SIGNAL_TOKENS = [
  "upload", "uploaded", "uploads", "uploading",
  "reupload", "reuploaded", "reuploads",
  "reuploading",
] as const;
export const EXPLICIT_UPLOAD_OWNER_TOKENS = [
  "owner", "owners", "user", "users", "enduser",
  "endusers", "manual", "manually", "direct",
  "directly", "self", "own", "my", "our", "your",
  "account", "admin", "operator", "proprietor",
  "personal", "private", "internal", "inhouse",
  "custom", "firstparty", "home", "owned",
  "accountholder",
] as const;
export const EXPLICIT_UPLOAD_BRAND_TOKENS = [
  "brand", "business", "company", "merchant",
] as const;
export const EXPLICIT_UPLOAD_MEDIA_TOKENS = [
  "photo", "photos", "photograph", "photographs",
  "image", "images", "picture", "pictures", "media",
  "video", "videos", "file", "files", "asset",
  "assets", "visual", "visuals", "artwork", "art",
  "graphic", "graphics", "illustration",
  "illustrations", "clip", "clips", "reel", "reels",
  "content", "creative", "design", "designs",
  "render", "renders", "still", "stills", "shot",
  "shots", "footage", "animation", "animations",
  "post", "posts", "snapshot", "snapshots",
  "pic", "pics", "img", "imgs",
] as const;
/* Brand-only tails: a library/gallery upload with no
   brand head is a stock-library shape (stock), a
   brand library/gallery asset is brand. */
export const EXPLICIT_BRAND_CONTEXT_TOKENS = [
  "library", "gallery",
] as const;
export const EXPLICIT_UPLOAD_CONTEXT_TOKENS = [
  "by", "from", "via", "through", "to", "for", "of",
  "at", "on", "in", "using",
  "the", "a", "an", "with", "original", "raw",
  "final", "new", "latest", "current", "selected",
  "real", "actual", "genuine", "authentic", "hero",
  "cover", "banner", "thumbnail", "thumb", "avatar",
  "portrait", "landscape", "profile", "product",
  "products", "campaign", "before", "after",
  "onsite", "replacement", "replace", "phone",
  "camera", "device", "mobile", "desktop",
  "computer", "menu", "listing", "listings",
  "version", "v", "jpg", "jpeg", "png",
  "webp", "gif", "mp4", "mov", "webm", "heic",
  "avif", "svg", "4k", "2k", "hd",
] as const;
const EXPLICIT_UPLOAD_OWNER_VOCAB: readonly string[] = [
  ...EXPLICIT_UPLOAD_SIGNAL_TOKENS,
  ...EXPLICIT_UPLOAD_OWNER_TOKENS,
  ...EXPLICIT_UPLOAD_MEDIA_TOKENS,
  ...EXPLICIT_UPLOAD_CONTEXT_TOKENS,
];
const EXPLICIT_UPLOAD_BRAND_VOCAB: readonly string[] = [
  ...EXPLICIT_UPLOAD_OWNER_VOCAB,
  ...EXPLICIT_UPLOAD_BRAND_TOKENS,
  ...EXPLICIT_BRAND_CONTEXT_TOKENS,
];
/* Whole-canonical segmentation into vocabulary words
   and digit/version chunks ("uploadedphotov2",
   "photo2024uploaded"); SQL mirrors with the same
   alternation regex over the same lists. */
function segmentsIntoVocab(
  canonical: string, vocab: readonly string[]): boolean {
  const reachable = new Array<boolean>(
    canonical.length + 1).fill(false);
  reachable[0] = true;
  for (let i = 0; i < canonical.length; i++) {
    if (!reachable[i]) continue;
    for (const word of vocab) {
      if (canonical.startsWith(word, i))
        reachable[i + word.length] = true;
    }
    const digits = canonical.slice(i).match(/^[0-9]+/);
    if (digits) reachable[i + digits[0].length] = true;
  }
  return reachable[canonical.length]!;
}
/* Descriptive upload/generate compound grammar
   (loop36 Slice B). A structured compound may carry
   a descriptive scene/sector phrase around the
   explicit signal, symmetrically for upload and
   generate: clinic-uploaded-photo / uploaded-
   treatment-room / owner-uploaded-interior /
   uploaded-by-owner-interior are owner exactly as
   ai-generated-interior / generated-treatment-
   image / ai-created-photo / generated-by-ai-
   interior are ai, in source, provider, claimed
   field and JSON ref keys/objects, domain/UI/API/
   SQL alike. Position is semantics: a descriptive
   prefix must be scene/sector vocabulary (an
   unknown actor prefix -- velmora-uploaded-photo,
   velmora-generated-photo -- stays stock), the
   object tail after the signal may be a descriptive
   phrase, and a by/from/via tail must name a
   first-party actor (owner/brand/user) for upload
   or ai/genai/provider/owner/brand for generate.
   Customer/client/staff/third-party and other
   guard tokens anywhere, negation, person-name
   tails and sentence words stay stock, never
   owner-false or AI-false. Caption/attribution
   text never calls the upload predicate; the
   attribution AI token path is unchanged.
   Loop37 B: the scene phrase may be a single
   UNKNOWN scene word (observatory, hammam,
   guesthouse) wherever position disambiguates it
   as the object, never the actor: after a known/
   first-party prefix + signal (owner-uploaded-
   observatory, clinic-uploaded-observatory,
   midjourney-generated-observatory), after a
   by-actor (uploaded-by-owner-observatory,
   generated-by-ai-observatory, generated-by-
   midjourney-observatory), before a by-actor
   (uploaded-observatory-by-owner), after an
   explicit ai/provider head (ai-generated-
   observatory, midjourney-observatory, flux-
   observatory), or between signal and a media
   noun (uploaded-observatory-photo, generated-
   observatory-image), glued/camel/spaced alike.
   A single unknown word with no disambiguator
   stays ambiguous stock (uploaded-velmora,
   generated-velmora, brand-velmora, velmora-
   uploaded-photo, observatory-uploaded-photo),
   and an unknown-actor upload (uploaded-by-
   visitor/guest/customer/client/staff/
   photographer/influencer/partner, visitor-
   uploaded-photo) is stock, never owner; an
   explicit ai/provider generate keeps ai even
   with a guard-actor tail (midjourney-generated-
   by-visitor), while a bare generated-by-visitor
   stays stock exactly as generated-by-velmora.
   Single source: scripts/genai-media-source-sql.mjs
   parses the DESCRIPTIVE_* / UNKNOWN_SCENE_*
   lists below and GENERATES migration 0098
   mirroring these predicates in pg_temp
   functions. */
export const DESCRIPTIVE_MEDIA_TOKENS = [
  "clinic", "dental", "medical", "aesthetics",
  "aesthetic", "beauty", "wellness", "health",
  "therapy", "treatment", "treatments",
  "consultation", "examination", "surgery",
  "surgical", "orthodontic", "implant", "implants",
  "veneer", "veneers", "whitening", "smile",
  "smiles", "teeth", "tooth", "gum", "gums",
  "braces", "aligner", "aligners", "skincare",
  "facial", "facials", "massage", "spa", "sauna",
  "salon", "barbershop", "hair", "hairstyle",
  "hairstyles", "balayage", "colour", "color",
  "colouring", "coloring", "cut", "cuts",
  "styling", "makeup", "manicure", "pedicure",
  "nails", "nail", "lash", "lashes", "brow",
  "brows", "waxing", "fitness", "gym", "yoga",
  "pilates", "workout", "training", "exercise",
  "physiotherapy", "rehabilitation", "recovery",
  "restaurant", "cafe", "bakery", "bar", "dining",
  "kitchen", "dish", "dishes", "food", "foods",
  "pasta", "pizza", "burger", "burgers", "salad",
  "salads", "dessert", "desserts", "cake", "cakes",
  "coffee", "brunch", "breakfast", "lunch",
  "dinner", "cuisine", "plating", "ingredient",
  "ingredients", "cocktail", "cocktails", "wine",
  "wines", "beer", "terrace", "patio", "seating",
  "table", "tables", "counter", "buffet",
  "catering", "wedding", "weddings", "birthday",
  "birthdays", "event", "events", "party",
  "parties", "celebration", "celebrations",
  "decor", "decoration", "decorations", "flower",
  "flowers", "floral", "plant", "plants",
  "greenery", "candle", "candles", "sourdough",
  "loaf", "loaves", "bread", "breads", "pastry",
  "pastries", "croissant", "croissants",
  "sandwich", "sandwiches", "soup", "soups",
  "steak", "steaks", "seafood", "fish", "shrimp",
  "prawns", "octopus", "calamari", "risotto",
  "spaghetti", "linguine", "penne", "fettuccine",
  "gnocchi", "lasagne", "lasagna", "tiramisu",
  "gelato", "icecream", "smoothie", "smoothies",
  "juice", "juices", "lemonade", "espresso",
  "cappuccino", "latte", "lattes", "matcha",
  "tea", "teas", "herbal", "spread",
  "platter", "platters", "board", "boards",
  "grazing", "feast", "banquet", "tasting",
  "hotel", "resort", "villa", "apartment",
  "apartments", "penthouse", "penthouses",
  "townhouse", "townhouses", "duplex", "loft",
  "lofts", "property", "properties", "house",
  "houses", "bedroom", "bedrooms", "bathroom",
  "bathrooms", "living", "lounge", "lounges",
  "balcony", "balconies", "garden", "gardens",
  "pool", "pools", "poolside", "beach", "beaches",
  "seaside", "oceanfront", "beachfront",
  "rooftop", "rooftops", "suite", "suites",
  "room", "rooms", "reception", "lobby",
  "lobbies", "entrance", "entrances", "hallway",
  "hallways", "corridor", "corridors", "waiting",
  "interior", "interiors", "exterior",
  "exteriors", "facade", "facades", "storefront",
  "storefronts", "shop", "shops", "store",
  "stores", "office", "offices", "workspace",
  "workspaces", "desk", "desks", "chair",
  "chairs", "sofa", "sofas", "bed", "beds",
  "furniture", "lighting", "window", "windows",
  "door", "doors", "floor", "floors", "flooring",
  "wall", "walls", "ceiling", "ceilings",
  "staircase", "staircases", "elevator",
  "elevators", "parking", "signage", "sign",
  "signs", "mirror", "mirrors", "basin", "basins",
  "wash", "washing", "shower", "showers", "bath",
  "baths", "saunas", "steam", "jacuzzi", "tub",
  "tubs", "floorplan", "floorplans", "layout",
  "layouts", "amenities", "amenity", "concierge",
  "lift", "lifts", "freehold", "leasehold",
  "furnished", "unfurnished", "serviced",
  "boutique", "charming", "character", "historic",
  "converted", "conversion", "conversions",
  "shell", "finished", "finishing", "finishes",
  "specification", "specifications",
  "modern", "luxury", "luxurious", "cozy",
  "cosy", "bright", "spacious", "elegant",
  "minimal", "minimalist", "contemporary",
  "traditional", "rustic", "mediterranean",
  "sea", "ocean", "view", "views", "sunset",
  "sunrise", "morning", "evening", "night",
  "daytime", "outdoor", "outdoors", "indoor",
  "indoors", "aerial", "drone", "panoramic",
  "scenic", "beautiful", "stunning", "premium",
  "deluxe", "executive", "family", "double",
  "twin", "single", "king", "queen", "master",
  "ensuite", "shared", "open", "plan", "fitted",
  "built", "bespoke", "renovated", "refurbished",
  "seasonal", "festive", "christmas", "summer",
  "winter", "spring", "autumn", "holiday",
  "holidays", "vacation", "travel",
  "destination", "destinations", "city", "town",
  "village", "street", "streets", "road",
  "roads", "building", "buildings",
  "architecture", "architectural", "landscape",
  "landscapes", "nature", "natural", "green",
  "blue", "golden", "white", "black", "red",
  "pink", "neutral", "warm", "cool", "soft",
  "bold", "vibrant", "calm", "serene",
  "relaxing", "peaceful", "romantic", "intimate",
  "lively", "bustling", "quiet",
  "closeup", "close", "detail", "details",
  "showcase", "featured", "lifestyle", "candid",
  "behind", "scenes", "scene", "angle",
  "angles", "perspective", "composition",
  "backdrop", "background", "foreground",
  "setting", "settings", "location",
  "locations", "venue", "venues", "space",
  "spaces", "area", "areas", "corner",
  "corners", "nook", "alcove", "booth",
  "booths", "bench", "benches", "shelf",
  "shelves", "shelving", "cabinet", "cabinets",
  "wardrobe", "wardrobes", "closet", "closets",
  "pantry", "laundry", "utility", "garage",
  "garages", "driveway", "driveways", "porch",
  "porches", "veranda", "verandas", "pergola",
  "pergolas", "gazebo", "gazebos", "deck",
  "decks", "patios", "courtyard", "courtyards",
  "fountain", "fountains", "fireplace",
  "fireplaces", "chimney", "chimneys", "roof",
  "roofs", "attic", "attics", "basement",
  "basements", "mezzanine", "mezzanines",
  "atrium", "atriums", "conservatory",
  "conservatories", "greenhouse", "greenhouses",
  "orchard", "orchards", "vineyard",
  "vineyards", "farm", "farms", "field",
  "fields", "meadow", "meadows", "forest",
  "forests", "woodland", "lake", "lakes",
  "river", "rivers", "harbour", "harbor",
  "marina", "marinas", "bay", "bays", "cliff",
  "cliffs", "coast", "coastal", "island",
  "islands", "malta", "gozo", "valletta",
  "sliema", "mosta", "birkirkara",
  "skin", "face", "faces", "hand", "hands",
  "foot", "feet", "body", "bodies", "result",
  "results", "transformation",
  "transformations", "glow", "glowing",
  "radiant", "healthy", "youthful",
  "tv", "television", "screen", "screens",
  "projector", "projectors", "speaker",
  "speakers", "car", "cars", "vehicle",
  "vehicles", "boat", "boats", "yacht",
  "yachts", "bicycle", "bicycles", "scooter",
  "scooters", "dog", "dogs", "cat", "cats",
  "pet", "pets", "animal", "animals", "bird",
  "birds", "horse", "horses", "waterfall",
  "waterfalls", "mountain", "mountains",
  "valley", "valleys", "sunshine", "rainbow",
  /* Loop41 B department/place scene modifiers:
     front-desk / back-office / house-keeping /
     food-beverage / guest-relations / sales /
     reservations / revenue / operations /
     clinical-practice / customer-service /
     night-shift scene phrases are descriptive
     place/department vocabulary (guard words
     guest/social/customer/marketing in the same
     phrase still relieve an upload/brand claim,
     exactly as a single guard scene word does). */
  "front", "back", "keeping", "housekeeping",
  "beverage", "relations", "sales",
  "reservations", "revenue", "operations",
  "division", "practice", "clinical",
  "service", "services", "shift",
  "department", "departments",
] as const;
export const DESCRIPTIVE_GUARD_TOKENS = [
  "customer", "customers", "client", "clients",
  "staff", "employee", "employees", "team",
  "member", "members", "guest", "guests",
  "visitor", "visitors", "vendor", "vendors",
  "supplier", "suppliers", "agency", "agencies",
  "partner", "partners", "photographer",
  "photographers", "videographer",
  "videographers", "creator", "creators",
  "influencer", "influencers", "patient",
  "patients", "tenant", "tenants", "seller",
  "sellers", "agent", "agents", "manager",
  "managers", "worker", "workers", "contractor",
  "contractors", "freelancer", "freelancers",
  "artist", "artists", "designer", "designers",
  "consultant", "consultants", "specialist",
  "specialists", "human", "humans", "person",
  "people", "man", "woman", "men", "women",
  "resident", "residents", "diner", "diners",
  "blogger", "bloggers", "developer",
  "developers", "architect", "architects",
  "manufacturer", "manufacturers", "portal",
  "portals", "contributor", "contributors",
  "platform", "platforms", "ambassador",
  "ambassadors", "sponsor", "sponsors",
  "thirdparty", "externalparty", "otherparty",
  "outsideparty", "nonowner", "someone",
  "somebody", "anyone", "other", "another",
  "delivery", "courier", "driver", "drivers",
  "third", "party", "ugc", "public",
  "community", "crowdsourced", "external",
  "outside", "unknown", "anonymous", "unnamed",
  "unattributed", "not", "no", "non", "never",
  "without", "none", "free",
  "stock", "licensed", "sample", "library",
  "gallery", "archive", "archival", "press",
  "publicity", "marketing", "commercial",
  "editorial", "promotional", "sponsored",
  "affiliate", "watermark", "copyright",
  "royalty", "placeholder", "template",
  "composite", "logo", "unsplash", "pexels",
  "pixabay", "shutterstock", "getty", "istock",
  "dreamstime", "depositphotos", "envato",
  "alamy", "instagram", "facebook", "tiktok",
  "youtube", "twitter", "linkedin", "pinterest",
  "snapchat", "reddit", "discord", "vimeo",
  "flickr", "website", "web", "internet",
  "online", "social", "canva", "photoshop",
  "lightroom", "whatsapp", "telegram",
  "scanner", "google", "drive", "dropbox",
  "icloud", "onedrive",
  "is", "are", "was", "were", "be", "been",
  "this", "that", "these", "those", "shows",
  "showing", "features", "featuring",
  "welcome", "discover", "enjoy", "please",
  "thanks", "thank", "yesterday",
  /* Acquisition/provision verbs are not an
     upload/generate claim (brand-supplied-photo,
     owner-provided-interior stay stock). */
  "supplied", "provided", "adding", "added",
  "submitted", "contributed", "donated",
  "gifted", "shared", "sent", "received",
  "imported", "exported", "downloaded",
  "sourced", "procured", "purchased", "bought",
  "rented", "leased", "borrowed", "hired",
  "commissioned", "engaged", "booked",
  "contracted", "outsourced", "delivered",
  "furnished", "obtained", "acquired", "given",
  "granted", "released", "issued", "handed",
  "transferred", "forwarded", "reposted",
  "posted", "published", "printed", "framed",
  "displayed", "featured", "shown",
  "presented", "prepared", "cooked", "served",
  "baked", "saved", "stored", "scanned",
  "edited", "cropped", "filtered", "enhanced",
  "retouched", "selected", "curated", "chosen",
  "picked",
] as const;
/* Corporate/provider prefix words exempt from the
   guard on the generate path only (google-imagen-
   interior, adobe-firefly-interior); on the upload
   path they stay guard (google-uploaded stock). */
export const DESCRIPTIVE_AI_GUARD_EXEMPT_TOKENS = [
  "google", "microsoft", "adobe", "meta",
  "amazon", "apple", "alibaba", "bytedance",
  "nvidia", "cloudflare", "stability", "black",
  "forest", "open",
] as const;
/* Possessive/sentence pronouns guard the
   generate path only (our ai photo / our-
   generated-interior stock; our-uploaded-
   interior is an owner upload compound). */
export const DESCRIPTIVE_AI_EXTRA_GUARD_TOKENS = [
  "our", "your", "we", "you", "us", "me", "my",
  "mine", "ours", "yours", "he", "she", "they",
  "them", "his", "her", "hers", "their",
  "theirs",
] as const;
export const DESCRIPTIVE_CREATION_VERB_TOKENS = [
  "created", "made", "rendered", "produced",
  "crafted", "designed", "illustrated",
  "drawn", "painted", "composed",
  "developed", "authored", "synthesised",
  "synthesized",
] as const;
/* Generic tokens excluded from descriptive
   segmentation/phrase vocabulary even though the
   loop34 generic list carries them: a stock/
   licensed/sample/template/library word can never
   be descriptive filler. */
export const DESCRIPTIVE_GLUED_EXCLUDE_TOKENS = [
  "stock", "licensed", "sample", "template",
  "composite", "placeholder", "library",
  "manual", "source", "origin", "provenance",
  "credit", "attribution",
] as const;
/* Loop37 B unknown-scene actor grammar (single
   source for SQL 0098): first-party upload actors
   whose by-tail scene may be one unknown word,
   ai/generate actors likewise, and guard actors
   who can never make an upload owner (visitor/
   guest/customer/client/staff/photographer/
   influencer/partner) yet do not cancel an
   explicit ai/provider generate claim. */
export const UNKNOWN_SCENE_UPLOAD_ACTOR_TOKENS = [
  "owner", "owners", "user", "users", "admin",
  "operator", "proprietor", "accountholder",
  "brand", "business", "company", "merchant",
  "phone", "camera", "device", "mobile",
  "desktop", "computer",
] as const;
export const UNKNOWN_SCENE_AI_ACTOR_TOKENS = [
  "ai", "genai", "owner", "owners", "user",
  "users", "admin", "operator", "proprietor",
  "accountholder", "brand", "business",
  "company", "merchant", "provider", "providers",
] as const;
export const UNKNOWN_SCENE_GUARD_ACTOR_TOKENS = [
  "visitor", "visitors", "guest", "guests",
  "customer", "customers", "client", "clients",
  "staff", "photographer", "photographers",
  "influencer", "influencers", "partner",
  "partners", "vendor", "vendors", "supplier",
  "suppliers", "agency", "agencies", "creator",
  "creators", "contributor", "contributors",
  "freelancer", "freelancers", "contractor",
  "contractors", "platform", "platforms",
  "portal", "portals", "employee", "employees",
  "member", "members", "ambassador",
  "ambassadors", "sponsor", "sponsors",
  "affiliate", "blogger", "bloggers", "artist",
  "artists", "designer", "designers",
  "consultant", "consultants", "specialist",
  "specialists", "resident", "residents",
  "diner", "diners", "patient", "patients",
  "tenant", "tenants", "seller", "sellers",
  "agent", "agents", "manager", "managers",
  "worker", "workers", "courier", "driver",
  "drivers", "manufacturer", "manufacturers",
  "architect", "architects", "developer",
  "developers", "videographer", "videographers",
  "team", "public", "community", "external",
  "outside", "anonymous", "unknown",
  "thirdparty", "externalparty", "otherparty",
  "outsideparty", "nonowner", "someone",
  "somebody", "anyone", "other", "another",
] as const;
/* Human-actor generate prefixes that stay stock
   even with an unknown scene (user/hand/custom-
   generated-observatory), exactly as loop36. */
export const UNKNOWN_SCENE_HUMAN_PREFIX_TOKENS = [
  "user", "users", "hand", "home", "custom",
  "self", "tailor", "freshly", "newly", "human",
] as const;
/* Ordinary-word provider + non-scene noun phrases
   stay stock (aurora borealis, imagine dragons,
   flux capacitor, synthetic leather, loop34
   pins): a provider/synthetic head
   with a single unknown tail is ai only when the
   tail can be a scene (midjourney-observatory,
   flux-observatory). Upload/ai-generated shapes
   with these words are unaffected. */
export const UNKNOWN_SCENE_NON_SCENE_TOKENS = [
  "borealis", "dragons", "capacitor", "leather",
] as const;
/* Loop38 B third-party actor + replace grammar
   (single source for SQL 0099). A third-party/
   other actor compound is stock, never owner/
   brand, even beside upload/replace/owner/brand
   words, and a bare third-party generate (no
   explicit ai/genai/provider claim) is never ai;
   an explicit ai/provider generate keeps ai
   exactly as loop37 (midjourney-generated-by-
   visitor). Replace is actor-gated, never a
   blanket owner signal: owner replace = owner,
   structured brand replace = brand, ai/provider
   replace = ai, unknown/third-party replace =
   stock. Provided/supplied stays acquisition
   stock for every actor (loop35/36 pins). */
export const THIRD_PARTY_ACTOR_TOKENS = [
  "third", "party", "thirdparty", "externalparty",
  "otherparty", "outsideparty", "partner",
  "partners", "vendor", "vendors", "supplier",
  "suppliers", "agency", "agencies",
  "photographer", "photographers",
  "videographer", "videographers", "guest",
  "guests", "customer", "customers", "client",
  "clients", "staff", "employee", "employees",
  "influencer", "influencers", "creator",
  "creators", "contributor", "contributors",
  "freelancer", "freelancers", "contractor",
  "contractors", "platform", "platforms",
  "portal", "portals", "visitor", "visitors",
  "member", "members", "team", "ambassador",
  "ambassadors", "sponsor", "sponsors",
  "affiliate", "blogger", "bloggers", "artist",
  "artists", "designer", "designers",
  "consultant", "consultants", "specialist",
  "specialists", "resident", "residents",
  "diner", "diners", "patient", "patients",
  "tenant", "tenants", "seller", "sellers",
  "agent", "agents", "manager", "managers",
  "worker", "workers", "courier", "driver",
  "drivers", "manufacturer", "manufacturers",
  "architect", "architects", "developer",
  "developers", "public", "community",
  "external", "outside", "anonymous", "unknown",
  "nonowner", "someone", "somebody", "anyone",
  "other", "another", "press", "ugc",
] as const;
/* Distinctive glued actor words: a scene word
   starting with one is an actor compound, never
   a scene (contributorobservatory); short/common
   actor words need a signal/media/owner boundary
   so guesthouse/steam/mother/clientele scenes
   are not actor compounds. */
export const THIRD_PARTY_GLUED_ACTOR_TOKENS = [
  "thirdparty", "externalparty", "otherparty",
  "outsideparty", "contributor", "contributors",
  "platform", "platforms", "portal", "portals",
  "creator", "creators", "partner", "partners",
  "vendor", "vendors", "supplier", "suppliers",
  "agency", "agencies", "photographer",
  "photographers", "videographer",
  "videographers", "customer", "customers",
  "influencer", "influencers", "freelancer",
  "freelancers", "contractor", "contractors",
  "visitor", "visitors", "employee", "employees",
  "ambassador", "ambassadors", "sponsor",
  "sponsors", "affiliate", "blogger", "bloggers",
  "manufacturer", "manufacturers", "nonowner",
  "someoneelse",
] as const;
export const REPLACE_SIGNAL_TOKENS = [
  "replacement", "replacements", "replaced",
  "replaces", "replacing", "replace", "swapped",
  "swapping", "swap",
] as const;
export const REPLACE_OWNER_ACTOR_TOKENS = [
  "owner", "owners", "user", "users", "admin",
  "operator", "proprietor", "accountholder",
  "enduser", "firstparty", "our", "your", "my",
  "self",
  "manually",
] as const;
export const REPLACE_BRAND_ACTOR_TOKENS = [
  "brand", "business", "company", "merchant",
] as const;
export const REPLACE_AI_ACTOR_TOKENS = [
  "ai", "genai", "provider", "providers",
] as const;
/* Loop39 B unknown-actor role grammar (single
   source for SQL 0100): person-role words that
   descriptive/generic scene vocabulary would
   otherwise read as a scene (concierge, family,
   master, king, queen, executive, stylist,
   editor, host, presenter) plus fresh sector
   roles. In ACTOR position -- by/with/from/via
   <role>, <role>-uploaded/replaced/replacement/
   generated, <role>-brand-asset, glued alike --
   a role is an unknown actor and the compound
   is stock, never owner/brand/ai, even beside
   an explicit owner/brand/ai word. In SCENE
   position the same word stays descriptive
   (uploaded-concierge-photo, owner-uploaded-
   family, brand-asset-concierge, family-room-
   uploaded-photo, uploaded-by-family-room).
   Position, not the word list, catches a fresh
   unknown NAME (replaced-by-zorvane, zorvane-
   uploaded-photo, owner-replaced-by-zorvane):
   see unknownActorStockValue below. */
export const UNKNOWN_ACTOR_ROLE_TOKENS = [
  "concierge", "concierges", "family", "master",
  "king", "queen", "executive", "executives",
  "stylist", "stylists", "editor", "editors",
  "host", "hosts", "hostess", "presenter",
  "presenters", "spokesperson", "director",
  "directors", "receptionist", "receptionists",
  "housekeeper", "housekeepers", "therapist",
  "therapists", "barista", "baristas",
  "sommelier", "landlord", "landlady", "broker",
  "brokers", "dentist", "dentists", "hygienist",
  "orthodontist", "surgeon", "nurse", "doctor",
  "physician", "pharmacist", "optician",
  "veterinarian", "groomer", "chef", "chefs",
  "waiter", "waitress", "valet", "porter",
  "intern", "volunteer", "neighbour", "neighbor",
  "friend", "cousin", "relative", "colleague",
  "coworker", "teammate", "housemate",
  "roommate", "outsider", "stranger", "newcomer",
  "assistant", "secretary", "marketer",
  "publisher", "distributor", "retailer",
  "franchisee", "licensee", "caretaker",
  "janitor", "cleaner", "guard", "guide",
  "instructor", "trainer", "coach", "masseuse",
  "esthetician", "colorist", "colourist",
  "manicurist", "realtor", "appraiser",
  "inspector", "surveyor", "plumber",
  "electrician", "carpenter", "painter",
  "gardener", "florist", "baker", "butcher",
  "cashier", "clerk", "attendant", "usher",
  "doorman", "lifeguard", "skipper", "captain",
  "sailor", "farmer", "winemaker", "brewer",
  "bartender", "server", "artisan", "tailor",
  "jeweller", "jeweler", "locksmith", "mover",
  "postman", "mailman", "teacher", "student",
  "parent", "mother", "father", "sister",
  "brother", "daughter", "son", "husband",
  "wife", "actor", "actress", "singer",
  "dancer", "musician", "writer", "author",
  "journalist", "reporter", "celebrity",
  "athlete", "lawyer", "accountant", "banker",
  "investor", "founder", "officer", "auditor",
  "analyst", "engineer", "technician",
  "mechanic", "supervisor", "builder", "model",
  "models",
  /* Loop41 B fresh role heads in hyphenated
     multi-word role phrases (team-leader,
     shift-leader, front-desk-agent is guard
     below, guest-relations-officer, chief-
     executive, lead-editor). */
  "leader", "leaders", "coordinator",
  "coordinators", "administrator",
  "administrators", "representative",
  "representatives", "associate",
  "associates", "advisor", "advisors",
  "adviser", "advisers", "clinician",
  "clinicians", "practitioner",
  "practitioners", "bellman", "bellhop",
  "gatekeeper", "doorkeeper", "chief",
  "lead",
] as const;
/* Loop41 B hyphenated multi-word role actors
   (single source for SQL 0101): a role phrase
   is 1-3 modifier tokens + a person-role head
   (front-desk-manager, duty-manager, head-
   chef, guest-relations-manager, sales-
   manager, front-desk-team, house-keeping-
   supervisor, social-media-manager, property/
   clinic/salon/restaurant/hotel-manager,
   treatment-room-supervisor, medical-
   director, customer-service-manager, ...).
   The HEAD decides the class exactly as the
   single head word does, so descriptiveTokens
   collapses the phrase to its head before
   every position grammar runs: actor position
   (front-desk-manager-uploaded-photo,
   uploaded-by-front-desk-manager, house-
   keeping-supervisor-uploaded-by-owner,
   owner-replaced-by-house-keeping-
   supervisor, <role-phrase>-brand-asset,
   brand-asset-by-<role-phrase>, <role-
   phrase>-generated-by-ai) is stock, never
   owner/brand/ai, even beside an explicit
   owner/brand/ai word; scene/guard position
   keeps the head class (owner-uploaded-
   house-keeping-supervisor owner, brand-
   asset-head-chef brand, ai/midjourney-
   generated-by-front-desk-manager and
   generated-by-ai-front-desk-manager ai,
   owner-uploaded-front-desk-manager stock
   exactly as owner-uploaded-manager). Guard
   heads below are the third-party person
   heads; role heads above are scene-allowed.
   An explicit owner/brand/ai modifier is not
   a role phrase (owner-supervisor-uploaded-
   by-owner, brand-supervisor-brand-asset,
   ai-manager-generated keep their class),
   and a scene phrase with no person head
   (family-room, master-suite, concierge-
   desk, front-desk, house-keeping) is never
   collapsed. Glued/camel/spaced/label forms
   collapse identically. */
export const HYPHEN_ROLE_GUARD_HEAD_TOKENS = [
  "manager", "managers", "team", "teams",
  "agent", "agents", "ambassador",
  "ambassadors", "artist", "artists",
  "blogger", "bloggers", "consultant",
  "consultants", "contractor", "contractors",
  "contributor", "contributors", "creator",
  "creators", "customer", "customers",
  "client", "clients", "designer",
  "designers", "developer", "developers",
  "driver", "drivers", "employee",
  "employees", "freelancer", "freelancers",
  "guest", "guests", "influencer",
  "influencers", "manufacturer",
  "manufacturers", "member", "members",
  "partner", "partners", "patient",
  "patients", "photographer",
  "photographers", "platform", "platforms",
  "portal", "portals", "resident",
  "residents", "seller", "sellers",
  "specialist", "specialists", "staff",
  "supplier", "suppliers", "tenant",
  "tenants", "vendor", "vendors",
  "videographer", "videographers",
  "visitor", "visitors", "worker", "workers",
  "courier", "couriers", "architect",
  "architects", "sponsor", "sponsors",
  "affiliate", "affiliates", "agency",
  "agencies", "diner", "diners",
] as const;
/* Modifier tokens that can never start/continue
   a role phrase: explicit actors, label heads,
   stock/logo/negation words, signals and
   prepositions are claim structure, not a
   department/qualifier modifier. */
export const HYPHEN_ROLE_MODIFIER_EXCLUDE_TOKENS = [
  "owner", "owners", "user", "users", "admin",
  "operator", "proprietor", "accountholder",
  "enduser", "firstparty", "brand", "business",
  "company", "merchant", "ai", "genai",
  "provider", "providers", "source", "origin",
  "provenance", "credit", "attribution",
  "type", "kind", "value", "name", "stock",
  "licensed", "sample", "template",
  "placeholder", "logo", "unsplash", "pexels",
  "pixabay", "shutterstock", "getty",
  "instagram", "facebook", "tiktok", "youtube",
  "canva", "photoshop", "not", "no", "non",
  "never", "without", "none", "free", "we",
  "you", "he", "she", "they", "them", "his",
  "her", "their", "our", "your", "my", "mine",
  "ours", "yours", "uploaded", "upload",
  "uploads", "uploading", "reupload",
  "reuploaded", "reuploads", "reuploading",
  "replaced", "replacement", "replacements",
  "replaces", "replacing", "replace",
  "swapped", "swapping", "swap", "generated",
  "generate", "generation", "generator",
  "diffusion", "synthetic", "generative",
  "microsoft", "google", "adobe", "meta",
  "amazon", "apple", "alibaba", "bytedance",
  "nvidia", "cloudflare", "stability",
  "created", "made", "rendered", "produced",
  "crafted", "designed", "illustrated",
  "drawn", "painted", "composed", "developed",
  "authored", "synthesised", "synthesized",
  "provided", "supplied", "by", "with", "from",
  "via", "through", "using", "for", "to", "of",
  "at", "on", "in",
] as const;
/* Label heads stripped before the claim grammar
   (Source:/provider:/mediaSource: <claim> is
   the same claim; provider only as a label,
   never when it is the actor head itself:
   provider-replaced/created/generated-photo
   keeps provider as the ai actor). */
export const HYPHEN_LABEL_HEAD_TOKENS = [
  "source", "origin", "provenance", "credit",
  "attribution", "type", "kind", "value",
  "name",
] as const;
/* Glued role-phrase boundaries: claim-structure
   words that end before the modifier segment
   (uploadedby<frontdesk>manager,
   aigeneratedby<frontdesk>manager,
   brandasset<customerservice>supervisor,
   owneruploaded<guestrelations>host). */
export const HYPHEN_GLUED_BOUNDARY_TOKENS = [
  "mediasource", "providername", "sourcetype",
  "reuploaded", "uploaded", "reupload",
  "upload", "replacement", "replacements",
  "replaced", "replaces", "replacing",
  "replace", "swapped", "swapping", "swap",
  "generated", "generate", "generation",
  "generator", "created", "rendered",
  "produced", "crafted", "designed",
  "illustrated", "drawn", "painted",
  "composed", "developed", "authored",
  "synthesised", "synthesized", "provided",
  "supplied", "brandassets", "brandasset",
  "brandlibrary", "brandgallery", "assets",
  "asset", "library", "gallery", "source",
  "origin", "provenance", "credit",
  "attribution", "providers", "provider",
  "owners", "owner", "users", "user", "admin",
  "operator", "proprietor", "accountholder",
  "enduser", "firstparty", "business",
  "company", "merchant", "brand", "genai",
  "ai", "through", "from", "with", "via",
  "using", "by", "for", "to", "of", "the",
  "and",
] as const;
/* Loop42 B unlisted hyphenated role/actor
   compounds (single source for SQL 0102):
   structural position grammar, not a role
   list. A multi-token compound carrying a
   token outside scene/guard/known vocabulary
   (wellness-barber, property-negotiator,
   department-head, senior-optometrist,
   zorvane-velmora) in ACTOR position --
   subject before an upload/replace/swap/
   creation/generate signal, a brand head or
   an explicit owner/brand/ai/provider +
   signal, the by/with/from/via/through/
   using tail of one, or between a brand
   head and its asset tail -- is stock,
   never owner/brand/ai, even beside an
   explicit owner/brand/ai word. An all-known
   descriptive scene compound (family-room,
   treatment-room, front-desk, sea-view-room,
   food-beverage, house-keeping, customer-
   service/social-media before ai-generated)
   is never flagged, and scene/guard position
   keeps its class (owner-uploaded-<compound>
   owner, uploaded-<compound>-photo owner,
   brand-asset-<compound> brand, ai/provider-
   generated-by-<compound> ai, generated-by-
   ai-<compound> ai). Glued/camel/spaced/
   label forms decide alike where the glued
   compound carries a known scene segment or
   is a long unknown subject before a
   generated/creation-by-ai tail. */
export const UNLISTED_HYPHEN_ACTOR_SIGNAL_TOKENS = [
  "upload", "uploaded", "uploads", "uploading",
  "reupload", "reuploaded", "reuploads",
  "reuploading", "replacement", "replacements",
  "replaced", "replaces", "replacing", "replace",
  "swapped", "swapping", "swap", "generated",
  "generate", "created", "made", "rendered",
  "produced", "crafted", "designed",
  "illustrated", "drawn", "painted", "composed",
  "developed", "authored", "synthesised",
  "synthesized", "provided", "supplied",
] as const;
export const UNLISTED_HYPHEN_ACTOR_PREP_TOKENS = [
  "by", "with", "from", "via", "through", "using",
] as const;
export const UNLISTED_HYPHEN_ACTOR_EXPLICIT_TOKENS = [
  "owner", "owners", "user", "users", "admin",
  "operator", "proprietor", "accountholder",
  "enduser", "firstparty", "brand", "business",
  "company", "merchant", "ai", "genai",
  "provider", "providers", "phone", "camera",
  "device", "mobile", "desktop", "computer",
  "account", "end", "first",
] as const;
const DESCRIPTIVE_MEDIA = new Set<string>(
  DESCRIPTIVE_MEDIA_TOKENS);
const DESCRIPTIVE_GUARD = new Set<string>(
  DESCRIPTIVE_GUARD_TOKENS);
const DESCRIPTIVE_AI_EXEMPT = new Set<string>(
  DESCRIPTIVE_AI_GUARD_EXEMPT_TOKENS);
const DESCRIPTIVE_AI_GUARD = new Set<string>([
  ...DESCRIPTIVE_GUARD_TOKENS.filter((token) =>
    !DESCRIPTIVE_AI_EXEMPT.has(token)),
  ...DESCRIPTIVE_AI_EXTRA_GUARD_TOKENS,
]);
const DESCRIPTIVE_CREATION_VERBS = new Set<string>(
  DESCRIPTIVE_CREATION_VERB_TOKENS);
const DESCRIPTIVE_GLUED_EXCLUDE = new Set<string>(
  DESCRIPTIVE_GLUED_EXCLUDE_TOKENS);
const UNKNOWN_SCENE_UPLOAD_ACTORS = new Set<string>(
  UNKNOWN_SCENE_UPLOAD_ACTOR_TOKENS);
const UNKNOWN_SCENE_AI_ACTORS = new Set<string>(
  UNKNOWN_SCENE_AI_ACTOR_TOKENS);
const UNKNOWN_SCENE_GUARD_ACTORS = new Set<string>(
  UNKNOWN_SCENE_GUARD_ACTOR_TOKENS);
const UNKNOWN_SCENE_HUMAN_PREFIX = new Set<string>(
  UNKNOWN_SCENE_HUMAN_PREFIX_TOKENS);
const UNKNOWN_SCENE_NON_SCENE = new Set<string>(
  UNKNOWN_SCENE_NON_SCENE_TOKENS);
const THIRD_PARTY_ACTORS = new Set<string>(
  THIRD_PARTY_ACTOR_TOKENS);
const REPLACE_SIGNALS = new Set<string>(
  REPLACE_SIGNAL_TOKENS);
const REPLACE_OWNER_ACTORS = new Set<string>(
  REPLACE_OWNER_ACTOR_TOKENS);
const REPLACE_BRAND_ACTORS = new Set<string>(
  REPLACE_BRAND_ACTOR_TOKENS);
const REPLACE_AI_ACTORS = new Set<string>(
  REPLACE_AI_ACTOR_TOKENS);
const UNKNOWN_ACTOR_ROLES = new Set<string>(
  UNKNOWN_ACTOR_ROLE_TOKENS);
const HYPHEN_ROLE_HEADS = new Set<string>([
  ...UNKNOWN_ACTOR_ROLE_TOKENS,
  ...HYPHEN_ROLE_GUARD_HEAD_TOKENS,
]);
const HYPHEN_ROLE_GUARD_HEADS = new Set<string>(
  HYPHEN_ROLE_GUARD_HEAD_TOKENS);
const HYPHEN_ROLE_MODIFIER_EXCLUDE = new Set<string>(
  HYPHEN_ROLE_MODIFIER_EXCLUDE_TOKENS);
const HYPHEN_LABEL_HEADS = new Set<string>(
  HYPHEN_LABEL_HEAD_TOKENS);
const HYPHEN_ROLE_HEAD_RE = new RegExp(
  [...HYPHEN_ROLE_HEADS]
    .sort((a, b) => b.length - a.length)
    .join("|"), "g");
const HYPHEN_GLUED_BOUNDARY_RE = new RegExp(
  [...HYPHEN_GLUED_BOUNDARY_TOKENS]
    .sort((a, b) => b.length - a.length)
    .join("|"), "g");
const DESCRIPTIVE_TOKENS_CACHE =
  new Map<string, string[]>();
const COLLAPSED_CANONICAL_CACHE =
  new Map<string, string>();
const DESCRIPTIVE_GENERIC = STRUCTURED_AI_GENERIC_TOKENS
  .filter((token) => !DESCRIPTIVE_GUARD.has(token)
    && !DESCRIPTIVE_GLUED_EXCLUDE.has(token));
const DESCRIPTIVE_PROVIDER = new Set<string>(
  GENAI_PROVIDER_CANONICAL_TOKENS);
const DESCRIPTIVE_UPLOAD_SIGNAL = new Set<string>(
  EXPLICIT_UPLOAD_SIGNAL_TOKENS);
const DESCRIPTIVE_BRAND_CONTEXT = new Set<string>(
  EXPLICIT_BRAND_CONTEXT_TOKENS);
const DESCRIPTIVE_KNOWN = new Set<string>([
  ...DESCRIPTIVE_MEDIA_TOKENS,
  ...EXPLICIT_UPLOAD_MEDIA_TOKENS,
  ...EXPLICIT_UPLOAD_CONTEXT_TOKENS,
  ...DESCRIPTIVE_GENERIC,
  ...EXPLICIT_UPLOAD_OWNER_TOKENS,
  ...EXPLICIT_UPLOAD_BRAND_TOKENS,
]);
const DESCRIPTIVE_VERSION =
  /^(?:v[0-9]+[a-z]?|[0-9]+[a-z]?|[a-z][0-9]+)$/;
/* Loop41 B: strip a label head, then collapse
   every hyphenated multi-word role phrase to
   its head token (see HYPHEN_ROLE_GUARD_HEAD_
   TOKENS). Position grammar downstream then
   decides actor vs scene/guard exactly as for
   the single head word. */
function stripHyphenLabelTokens(
  tokensIn: string[]): string[] {
  let tokens = tokensIn;
  for (;;) {
    if (tokens.length >= 2
        && ((tokens[0] === "media"
            && tokens[1] === "source")
          || (tokens[0] === "provider"
            && tokens[1] === "name")
          || (tokens[0] === "source"
            && tokens[1] === "type"))) {
      tokens = tokens.slice(2);
      continue;
    }
    if (tokens.length >= 2
        && HYPHEN_LABEL_HEADS.has(tokens[0]!)) {
      tokens = tokens.slice(1);
      continue;
    }
    /* Provider as a label only: provider-<claim>
       where the claim does not start with a
       signal/media actor tail (provider-
       replaced/created/generated/uploaded-
       photo keeps provider as the actor). */
    if (tokens.length >= 2
        && tokens[0] === "provider"
        && !HYPHEN_ROLE_MODIFIER_EXCLUDE.has(
          tokens[1]!)
        && !(EXPLICIT_UPLOAD_MEDIA_TOKENS as readonly string[])
          .includes(tokens[1]!)) {
      tokens = tokens.slice(1);
      continue;
    }
    return tokens;
  }
}
function hyphenRoleModifierOk(token: string): boolean {
  return (token.length >= 2
      || token === "a")
    && !HYPHEN_ROLE_MODIFIER_EXCLUDE.has(token)
    && !DESCRIPTIVE_PROVIDER.has(token);
}
function collapseHyphenRoleTokens(
  tokensIn: string[]): string[] {
  const tokens = stripHyphenLabelTokens(tokensIn);
  const out: string[] = [];
  for (let i = 0; i < tokens.length;) {
    let collapsed = false;
    /* Longest phrase first: 3, 2, then 1
       modifier token(s) + person-role head. */
    for (let mods = 3; mods >= 1; mods--) {
      /* Brand context is not a modifier:
         brand-asset-head-chef collapses
         head-chef, never asset-head-chef. */
      if (i > 0 && tokens[i - 1] === "brand"
          && ["asset", "assets", "library",
            "gallery"].includes(tokens[i]!))
        continue;
      const head = tokens[i + mods];
      if (!head || !HYPHEN_ROLE_HEADS.has(head))
        continue;
      const modifiers = tokens.slice(i, i + mods);
      if (!modifiers.every(hyphenRoleModifierOk))
        continue;
      out.push(head);
      i += mods + 1;
      collapsed = true;
      break;
    }
    if (!collapsed) {
      out.push(tokens[i]!);
      i++;
    }
  }
  return out;
}
/* Glued label head: sourceowneruploadedphoto,
   providerfrontdeskmanageruploadedphoto,
   mediasourceowneruploadedphoto are the same
   claim as the separated label form; a glued
   provider actor head (providerreplacedphoto,
   providercreatedphoto, providergenerated-
   photo, provideruploadedphoto) is kept. */
function stripGluedHyphenLabel(
  canonical: string): string {
  let out = canonical;
  for (;;) {
    const label = ["mediasource", "providername",
      "sourcetype", "provenance", "attribution",
      "source", "origin", "credit"]
      .find((head) => out.length > head.length
        && out.startsWith(head));
    if (label) {
      out = out.slice(label.length);
      continue;
    }
    if (out.startsWith("provider")
        && out.length > "provider".length
        && !/^(?:replaced|replacement|created|generated|generate|uploaded|upload|photo|image|picture|media|asset|visual|artwork|video|file)/
          .test(out.slice("provider".length))) {
      out = out.slice("provider".length);
      continue;
    }
    return out;
  }
}
/* Glued role phrase: the modifier segment
   between the last claim-structure boundary
   and the head collapses away
   (frontdeskmanageruploadedphoto ->
   manageruploadedphoto, aigeneratedby-
   frontdeskmanager -> aigeneratedbymanager,
   generatedbyaifrontdeskmanager ->
   generatedbyaimanager, owneruploaded-
   guestrelationshost -> owneruploadedhost,
   velmorasupervisorgeneratedbyai ->
   supervisorgeneratedbyai). An explicit
   modifier segment (ownermanager, brand-
   manager, aimanager) never collapses. */
function collapseGluedHyphenRole(
  canonicalIn: string): string {
  let canonical = stripGluedHyphenLabel(canonicalIn);
  /* A modifier segment is a department/
     qualifier phrase, never claim structure:
     it cannot contain a signal/prep/explicit
     word (aigeneratedbyfrontdesk is not a
     modifier; frontdesk after by is). Weak
     substrings inside modifier words
     (customer, office, relations) are fine. */
  const modifierOk = (modifier: string) =>
    modifier.length >= 3
    && !HYPHEN_ROLE_MODIFIER_EXCLUDE.has(modifier)
    && !DESCRIPTIVE_PROVIDER.has(modifier)
    && !/^(?:owner|brand|ai|genai|provider|source|origin|stock|logo|template|placeholder)/
      .test(modifier)
    && !/(?:uploaded|upload|replaced|replacement|generated|created|rendered|provided|supplied|brandasset|mediasource|providername|source|origin|provider|owner|brand|genai|through|using|with|from|via|by)/
      .test(modifier)
    && !/^(?:assets|asset|library|gallery).+/
      .test(modifier);
  for (let round = 0; round < 4; round++) {
    let best: { start: number; headAt: number;
      head: string } | undefined;
    const boundaryStarts = [0];
    for (const match of canonical
        .matchAll(HYPHEN_GLUED_BOUNDARY_RE))
      boundaryStarts.push(
        match.index + match[0].length);
    for (const match of canonical
        .matchAll(HYPHEN_ROLE_HEAD_RE)) {
      const at = match.index;
      const head = match[0];
      if (at <= 0) continue;
      /* Candidate modifier starts: the start
         of the value and the end of every
         claim-structure boundary word before
         the head; the earliest valid start
         (longest modifier) wins. */
      for (const start of boundaryStarts) {
        if (start >= at) break;
        /* Brand context is not a modifier:
           brandassetchef / brandasset-
           housekeepingsupervisor keep asset. */
        if (start > 0
            && canonical.slice(0, start)
              .endsWith("brand")
            && ["asset", "assets", "library",
              "gallery"].includes(
                canonical.slice(start, at)))
          continue;
        if (!modifierOk(canonical.slice(start, at)))
          continue;
        best = { start, headAt: at, head };
        break;
      }
      if (best) break;
    }
    if (!best) return canonical;
    canonical = canonical.slice(0, best.start)
      + best.head
      + canonical.slice(best.headAt + best.head.length);
  }
  return canonical;
}
/* Canonical form after label strip + role-
   phrase collapse, separated and glued alike;
   every structured predicate below reads it. */
function collapsedMediaCanonical(value: string): string {
  const cached = COLLAPSED_CANONICAL_CACHE.get(value);
  if (cached !== undefined) return cached;
  const tokens = descriptiveTokens(value);
  const result = tokens.length !== 1
    ? tokens.join("")
    : collapseGluedHyphenRole(tokens[0]!);
  if (COLLAPSED_CANONICAL_CACHE.size > 5000)
    COLLAPSED_CANONICAL_CACHE.clear();
  COLLAPSED_CANONICAL_CACHE.set(value, result);
  return result;
}
function descriptiveTokens(value: string): string[] {
  const cached = DESCRIPTIVE_TOKENS_CACHE.get(value);
  if (cached) return cached;
  const result = collapseHyphenRoleTokens(value
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .toLowerCase().split(/[^a-z0-9]+/)
    .filter(Boolean));
  if (DESCRIPTIVE_TOKENS_CACHE.size > 5000)
    DESCRIPTIVE_TOKENS_CACHE.clear();
  DESCRIPTIVE_TOKENS_CACHE.set(value, result);
  return result;
}
/* Loop38 B glued third-party actor adjacency: an
   actor word beside an upload/replace/provided/
   supplied/generate/media/owner/brand boundary
   (contributoruploadedbyowner, owneruploaded-
   contributorphoto, brandassetplatform,
   thirdpartybrandphoto). Left/right boundaries
   keep guesthouse/steam/mother/clientele scenes
   from reading as guest/team/other/client. SQL
   0099 builds the identical regex from the same
   THIRD_PARTY_ACTOR_TOKENS list. */
const THIRD_PARTY_ACTOR_ALT = [...THIRD_PARTY_ACTOR_TOKENS]
  .sort((a, b) => b.length - a.length).join("|");
const THIRD_PARTY_GLUED_RE = new RegExp(
  `(?:^|uploaded|upload|replacements|replacement|replaced|replaces|replacing|replace|swapped|swapping|swap|provided|supplied|generated|created|by|with|from|owners|owner|brand|business|company|merchant|assets|asset|library|gallery|photo|image|media|source|provider|origin|genai|ai)`
  + `(${THIRD_PARTY_ACTOR_ALT})`
  + `(?:uploaded|upload|replacements|replacement|replaced|replaces|replacing|replace|swapped|swapping|swap|provided|supplied|generated|created|photos|photo|images|image|media|assets|asset|library|gallery|owners|owner|brand|business|company|merchant|by|with|from|genai|ai|kit|$)`);
function thirdPartyGluedWord(word: string): boolean {
  if (THIRD_PARTY_ACTORS.has(word)) return true;
  if (THIRD_PARTY_GLUED_RE.test(word)) return true;
  const actors = [...THIRD_PARTY_ACTOR_TOKENS]
    .sort((a, b) => b.length - a.length);
  for (const actor of actors) {
    if (word.startsWith(actor)
        && word.length > actor.length) {
      if ((THIRD_PARTY_GLUED_ACTOR_TOKENS as readonly string[])
          .includes(actor)) return true;
      const rest = word.slice(actor.length);
      /* Actor + unknown scene tail is an actor
         compound (guestobservatory); actor +
         descriptive scene compound is a scene
         (guestroom, guesthouse, publicarea,
         externalview, communitygarden). */
      if (rest.length >= 3
          && !segmentsIntoVocab(rest, [
            ...DESCRIPTIVE_MEDIA_TOKENS,
            ...EXPLICIT_UPLOAD_MEDIA_TOKENS,
            ...EXPLICIT_UPLOAD_CONTEXT_TOKENS]))
        return true;
    }
    if (word.endsWith(actor)
        && word.length > actor.length
        && word.length - actor.length >= 3)
      return true;
  }
  return false;
}
function thirdPartyActorValue(value: string): boolean {
  const tokens = descriptiveTokens(value);
  /* first-party is a first-party owner claim
     (loop35 pin), never a third-party actor;
     third/external/other/outside + party is. */
  if (tokens.some((token, i) =>
      (THIRD_PARTY_ACTORS.has(token)
        && token !== "third" && token !== "party")
      || (token === "party"
        && ["third", "external", "other", "outside"]
          .includes(tokens[i - 1] ?? ""))))
    return true;
  const canonical = collapsedMediaCanonical(value);
  return THIRD_PARTY_GLUED_RE.test(canonical);
}
function isDescriptivePhrase(
  tokens: string[], guard: Set<string>,
  allowSingleUnknown = false): boolean {
  if (!tokens.length || tokens.length > 6)
    return false;
  if (tokens.some((token) => guard.has(token)))
    return false;
  /* A person-name token that is not scene
     vocabulary is an actor credit, never a
     descriptive object (uploaded-jane-doe-
     interior, ai-generated-maria-garcia). */
  if (tokens.some((token) => PERSON_NAME.has(token)
      && !DESCRIPTIVE_MEDIA.has(token)))
    return false;
  if (tokens.every((token) =>
      DESCRIPTIVE_KNOWN.has(token)
      || DESCRIPTIVE_VERSION.test(token)))
    return true;
  /* Arbitrary descriptive phrase: two or more
     object words after the signal (uploaded-
     sourdough-loaf, generated-brunch-spread).
     A single unknown word is an unknown actor/
     provider shape and stays stock UNLESS the
     caller position disambiguates it as the
     scene object (loop37: owner-uploaded-
     observatory, uploaded-by-owner-observatory,
     midjourney-observatory); guard/person words
     above still relieve either way. */
  if (allowSingleUnknown && tokens.length === 1)
    return tokens[0]!.length >= 3;
  return tokens.length >= 2 && tokens.every(
    (token) => DESCRIPTIVE_KNOWN.has(token)
      || DESCRIPTIVE_VERSION.test(token)
      || token.length >= 3);
}
function descriptivePrefixOk(
  tokens: string[], allowed: Set<string>): boolean {
  return tokens.every((token) => allowed.has(token)
    || DESCRIPTIVE_VERSION.test(token));
}
const DESCRIPTIVE_PREPS = new Set([
  "by", "from", "via", "through", "with",
  "using",
]);
function descriptiveTailOk(
  tokens: string[], kind: "upload" | "ai",
  allowSingleUnknown = false,
  allowGuardActor = false,
): boolean {
  const guard = kind === "ai"
    ? DESCRIPTIVE_AI_GUARD : DESCRIPTIVE_GUARD;
  if (!tokens.length) return true;
  const prep = tokens.findIndex((token) =>
    DESCRIPTIVE_PREPS.has(token));
  if (prep < 0)
    return isDescriptivePhrase(
      tokens, guard, allowSingleUnknown);
  const before = tokens.slice(0, prep);
  let after = tokens.slice(prep + 1);
  while (after[0] === "the" || after[0] === "a"
    || after[0] === "an") after = after.slice(1);
  if (!after.length) return false;
  /* Place tail: uploaded-from-treatment-room,
     generated-from-clinic-interior. Scene
     vocabulary only; an unknown/person/stock
     place stays stock. */
  if (tokens[prep] === "from"
      || tokens[prep] === "via") {
    if (after.every((token) =>
        DESCRIPTIVE_MEDIA.has(token)
        || DESCRIPTIVE_KNOWN.has(token)
        || DESCRIPTIVE_VERSION.test(token))
      && !after.some((token) => guard.has(token)
        || (PERSON_NAME.has(token)
          && !DESCRIPTIVE_MEDIA.has(token))))
      return !before.length
        || isDescriptivePhrase(
          before, guard, allowSingleUnknown);
    /* Unknown scene place with a media/descriptive
       tail (uploaded-from-observatory-photo,
       generated-from-observatory-image); a single
       unknown place stays ambiguous stock
       (uploaded-from-velmora). */
    if (after.length >= 2
      && isDescriptivePhrase(after, guard))
      return !before.length
        || isDescriptivePhrase(
          before, guard, allowSingleUnknown);
  }
  let actorLength = 0;
  const first = after[0]!;
  const second = after[1] ?? "";
  if (kind === "upload") {
    if (UNKNOWN_SCENE_UPLOAD_ACTORS.has(first))
      actorLength = 1;
    else if ((first === "account"
        && second === "owner")
      || (first === "end" && second === "user"))
      actorLength = 2;
  } else {
    if (UNKNOWN_SCENE_AI_ACTORS.has(first)
      || DESCRIPTIVE_PROVIDER.has(first))
      actorLength = 1;
    else if (EXPLICIT_AI_UNION.has(first + second))
      actorLength = 2;
    /* Explicit ai/provider generate with a guard-
       actor tail stays ai (midjourney-generated-
       by-visitor); bare generated-by-visitor has
       no explicit claim and stays stock. Upload
       never gets this exception. */
    else if (allowGuardActor
      && (UNKNOWN_SCENE_GUARD_ACTORS.has(first)
        || (first.length >= 3
          && !guard.has(first)
          && !PERSON_NAME.has(first))))
      actorLength = 1;
  }
  if (!actorLength) return false;
  /* A named first-party/ai actor disambiguates a
     single unknown scene word on either side of
     the prep (uploaded-observatory-by-owner,
     uploaded-by-owner-observatory). */
  if (before.length
    && !isDescriptivePhrase(before, guard, true))
    return false;
  const rest = after.slice(actorLength);
  if (!rest.length) return true;
  /* Guard-actor credit after an ai actor
     (generated-by-ai-visitor) is not a scene. */
  if (kind === "ai"
    && (allowGuardActor || first === "ai"
      || first === "genai"
      || DESCRIPTIVE_PROVIDER.has(first))
    && rest.every((token) =>
      UNKNOWN_SCENE_GUARD_ACTORS.has(token)))
    return true;
  return isDescriptivePhrase(rest, guard, true);
}

/* Loop37 B glued unknown scene: a single-token
   canonical compound (uploadedobservatoryphoto,
   owneruploadedobservatory, uploadedbyowner-
   observatory, generatedobservatoryimage,
   generatedbyaiobservatory, midjourney-
   observatory) carries the same position grammar
   as the separated/camel form. Only single-token
   values use it, so a separated guard/person tail
   can never re-glue into a claim. The scene word
   itself must not be a guard/person/stock/logo/
   actor word. SQL 0098 mirrors these patterns. */
const UNKNOWN_SCENE_REJECT =
  /(?:stock|logo|unknown|template|placeholder|unsplash|pexels|pixabay|shutterstock|getty|instagram|facebook|tiktok|youtube|canva|photoshop|upload|generated|created|replaced|replacement)/;
function unknownSceneWord(
  word: string, guard: Set<string>): boolean {
  return /^[a-z]{3,}$/.test(word)
    && !guard.has(word)
    && !PERSON_NAME.has(word)
    && !thirdPartyGluedWord(word)
    && !UNKNOWN_SCENE_REJECT.test(word)
    && !segmentsIntoVocab(word, PERSON_NAME_TOKENS)
    && !/^(?:by|from|via|through|with|using)/
      .test(word);
}
function unknownSceneActorAlt(
  actors: readonly string[]): string {
  return [...actors,
    ...actors.map((actor) => `the${actor}`),
    "accountowner", "enduser"]
    .sort((a, b) => b.length - a.length).join("|");
}
function unknownSceneGluedUploadClass(
  canonical: string,
): "owner" | "brand" | undefined {
  const uploadPrefixVocab = [
    ...DESCRIPTIVE_MEDIA_TOKENS,
    ...EXPLICIT_UPLOAD_MEDIA_TOKENS,
    ...EXPLICIT_UPLOAD_CONTEXT_TOKENS,
    ...EXPLICIT_UPLOAD_OWNER_TOKENS,
    ...EXPLICIT_UPLOAD_BRAND_TOKENS,
  ];
  const actorAlt = unknownSceneActorAlt(
    UNKNOWN_SCENE_UPLOAD_ACTOR_TOKENS);
  const byActor = canonical.match(new RegExp(
    `^([a-z]*?)(?:reuploaded|uploaded|upload)by`
    + `(${actorAlt})([a-z]{3,})$`));
  if (byActor
    && (!byActor[1]
      || segmentsIntoVocab(
        byActor[1], uploadPrefixVocab))
    && unknownSceneWord(
      byActor[3]!, DESCRIPTIVE_GUARD))
    return /(?:brand|business|company|merchant)$/
      .test(byActor[2]!) ? "brand" : "owner";
  const brandAsset = canonical.match(
    /^brand(?:asset|assets|library|gallery)([a-z]{3,})$/);
  if (brandAsset && unknownSceneWord(
      brandAsset[1]!, DESCRIPTIVE_GUARD))
    return "brand";
  const suffixes = [
    ...EXPLICIT_UPLOAD_MEDIA_TOKENS,
    ...DESCRIPTIVE_MEDIA_TOKENS,
  ].sort((a, b) => b.length - a.length);
  /* Longest signal only: uploadedjanedoephoto must
     not re-parse as upload + edjanedoe + photo. */
  const headSignal = ["reuploaded", "uploaded",
    "uploading", "reupload", "upload"]
    .find((signal) => canonical.startsWith(signal));
  if (headSignal) {
    const signal = headSignal;
    let rest = canonical.slice(signal.length);
    const fromPlace = rest.match(
      /^(?:from|via)([a-z]{3,})$/);
    if (fromPlace) rest = fromPlace[1]!;
    for (const suffix of suffixes) {
      if (rest.length > suffix.length + 2
        && rest.endsWith(suffix)
        && unknownSceneWord(
          rest.slice(0, -suffix.length),
          DESCRIPTIVE_GUARD))
        return "owner";
    }
    const sceneByActor = rest.match(new RegExp(
      `^([a-z]{3,})(?:photo|image|picture|media)?by`
      + `(${actorAlt})$`));
    if (sceneByActor && unknownSceneWord(
        sceneByActor[1]!, DESCRIPTIVE_GUARD))
      return /(?:brand|business|company|merchant)$/
        .test(sceneByActor[2]!) ? "brand" : "owner";
  }
  for (let i = 3; i < canonical.length; i++) {
    const prefix = canonical.slice(0, i);
    if (!segmentsIntoVocab(prefix, uploadPrefixVocab))
      continue;
    const rest = canonical.slice(i);
    const signal = [...EXPLICIT_UPLOAD_SIGNAL_TOKENS]
      .sort((a, b) => b.length - a.length)
      .find((candidate) => rest.startsWith(candidate));
    if (signal) {
      const scene = rest.slice(signal.length);
      if (unknownSceneWord(scene, DESCRIPTIVE_GUARD))
        return /(?:brand|business|company|merchant)/
          .test(prefix) ? "brand" : "owner";
    }
  }
  return undefined;
}
function unknownSceneGluedAiValue(
  canonical: string): boolean {
  const guard = DESCRIPTIVE_AI_GUARD;
  const guardActorAlt =
    UNKNOWN_SCENE_GUARD_ACTOR_TOKENS.join("|");
  for (const provider of
      GENAI_PROVIDER_CANONICAL_TOKENS) {
    if (provider.length < 3
      || canonical.length <= provider.length
      || !canonical.startsWith(provider)) continue;
    const rest = canonical.slice(provider.length);
    if (unknownSceneWord(rest, guard)
      && !UNKNOWN_SCENE_NON_SCENE.has(rest))
      return true;
    const generatedScene = rest.match(
      /^(?:generated|created|made|rendered|produced|crafted|designed)([a-z]{3,})$/);
    if (generatedScene && unknownSceneWord(
        generatedScene[1]!, guard)
      && !UNKNOWN_SCENE_NON_SCENE.has(
        generatedScene[1]!)) return true;
    const generatedByActor = rest.match(new RegExp(
      `^(?:generated|created|made|rendered)by`
      + `(?:${guardActorAlt})$`));
    if (generatedByActor) return true;
    const generatedByUnknown = rest.match(
      /^(?:generated|created|made|rendered)by([a-z]{3,})$/);
    if (generatedByUnknown && unknownSceneWord(
        generatedByUnknown[1]!, guard)) return true;
    if (new RegExp(`^by(?:${guardActorAlt})$`)
        .test(rest)) return true;
  }
  const actorAlt = unknownSceneActorAlt([
    ...UNKNOWN_SCENE_AI_ACTOR_TOKENS,
    ...GENAI_PROVIDER_CANONICAL_TOKENS
      .filter((token) => token.length >= 3),
  ]);
  const byActor = canonical.match(new RegExp(
    `^(?:generated|created|made|rendered|produced|crafted|designed)by`
    + `(${actorAlt})([a-z]{3,})$`));
  if (byActor && (unknownSceneWord(byActor[2]!, guard)
      || UNKNOWN_SCENE_GUARD_ACTORS.has(byActor[2]!)))
    return true;
  const explicitScene = canonical.match(
    /^(?:synthetic|diffusion|generative)([a-z]{3,})$/);
  if (explicitScene && unknownSceneWord(
      explicitScene[1]!, guard)
    && !UNKNOWN_SCENE_NON_SCENE.has(
      explicitScene[1]!)) return true;
  const suffixes = [
    ...EXPLICIT_UPLOAD_MEDIA_TOKENS,
    ...DESCRIPTIVE_MEDIA_TOKENS,
  ].sort((a, b) => b.length - a.length);
  const headSignal = ["generated", "generate"]
    .find((signal) => canonical.startsWith(signal));
  if (headSignal) {
    const signal = headSignal;
    let rest = canonical.slice(signal.length);
    const fromPlace = rest.match(
      /^(?:from|via)([a-z]{3,})$/);
    if (fromPlace) rest = fromPlace[1]!;
    for (const suffix of suffixes) {
      if (rest.length > suffix.length + 2
        && rest.endsWith(suffix)
        && unknownSceneWord(
          rest.slice(0, -suffix.length), guard))
        return true;
    }
    const sceneByActor = rest.match(new RegExp(
      `^([a-z]{3,})(?:photo|image|picture|media)?by`
      + `(?:${actorAlt})$`));
    if (sceneByActor && unknownSceneWord(
        sceneByActor[1]!, guard)) return true;
  }
  const aiPrefixVocab = [
    ...DESCRIPTIVE_MEDIA_TOKENS,
    ...EXPLICIT_UPLOAD_MEDIA_TOKENS,
    ...EXPLICIT_UPLOAD_CONTEXT_TOKENS,
    ...DESCRIPTIVE_GENERIC,
    ...EXPLICIT_UPLOAD_OWNER_TOKENS,
    ...EXPLICIT_UPLOAD_BRAND_TOKENS,
    "ai", "genai", "generative", "synthetic",
    "diffusion", "generate", "generation",
    "generator", ...DESCRIPTIVE_CREATION_VERB_TOKENS,
    ...GENAI_PROVIDER_CANONICAL_TOKENS,
  ];
  for (let i = 2; i < canonical.length; i++) {
    const prefix = canonical.slice(0, i);
    if (UNKNOWN_SCENE_HUMAN_PREFIX.has(prefix)
      || !segmentsIntoVocab(prefix, aiPrefixVocab))
      continue;
    const rest = canonical.slice(i);
    if (!rest.startsWith("generated")) continue;
    if (unknownSceneWord(
        rest.slice("generated".length), guard))
      return true;
  }
  return false;
}
function descriptiveUploadClass(
  value: string,
): "owner" | "brand" | undefined {
  const canonical = collapsedMediaCanonical(value);
  /* Glued/camel canonical segmentation into
     upload vocabulary + descriptive scene words
     (clinicuploadedphoto, uploadedtreatmentroom,
     owneruploadedinterior, uploadedbyowner-
     interior, brandassetinterior). A guard word
     (customer/stock/thirdparty) is not in the
     vocabulary and breaks the segmentation. */
  const brandVocab = [
    ...EXPLICIT_UPLOAD_BRAND_VOCAB,
    ...DESCRIPTIVE_MEDIA_TOKENS];
  const ownerVocab = [
    ...EXPLICIT_UPLOAD_OWNER_VOCAB,
    ...DESCRIPTIVE_MEDIA_TOKENS];
  const hasSignal = canonical.includes("upload");
  if (segmentsIntoVocab(canonical, brandVocab)) {
    if (canonical.includes("brand")
      && (hasSignal || canonical.includes("asset")
        || EXPLICIT_BRAND_CONTEXT_TOKENS.some(
          (token) => canonical.includes(token))
        || EXPLICIT_UPLOAD_MEDIA_TOKENS.some(
          (token) => canonical.includes(token))
        || DESCRIPTIVE_MEDIA_TOKENS.some(
          (token) => canonical.includes(token))))
      return "brand";
    if (hasSignal
      && EXPLICIT_UPLOAD_BRAND_TOKENS.some(
        (token) => token !== "brand"
          && canonical.includes(token)))
      return "brand";
  }
  if (hasSignal
    && segmentsIntoVocab(canonical, ownerVocab))
    return "owner";
  const tokens = descriptiveTokens(value);
  /* Loop37 glued unknown scene (single token
     only): uploadedobservatoryphoto,
     owneruploadedobservatory, uploadedbyowner-
     observatory. */
  if (tokens.length === 1) {
    const glued = unknownSceneGluedUploadClass(
      canonical);
    if (glued) return glued;
  }
  if (tokens.length < 2 || tokens.length > 8)
    return undefined;
  if (tokens.some((token) =>
      DESCRIPTIVE_GUARD.has(token)
      || EXPLICIT_AI_UNION.has(token)
      || DESCRIPTIVE_CREATION_VERBS.has(token)))
    return undefined;
  const signal = tokens.findIndex((token) =>
    DESCRIPTIVE_UPLOAD_SIGNAL.has(token));
  const uploadPrefix = new Set<string>([
    ...DESCRIPTIVE_MEDIA_TOKENS,
    ...EXPLICIT_UPLOAD_MEDIA_TOKENS,
    ...EXPLICIT_UPLOAD_CONTEXT_TOKENS,
    ...EXPLICIT_UPLOAD_OWNER_TOKENS,
    ...EXPLICIT_UPLOAD_BRAND_TOKENS,
  ]);
  if (tokens.includes("brand")) {
    if (signal >= 0) {
      if (descriptivePrefixOk(
          tokens.slice(0, signal), uploadPrefix)
        && descriptiveTailOk(
          tokens.slice(signal + 1), "upload",
          signal > 0))
        return "brand";
      return undefined;
    }
    const rest = tokens.filter(
      (token) => token !== "brand");
    if (rest.length
      && (rest.some((token) => token === "asset"
          || token === "assets"
          || DESCRIPTIVE_BRAND_CONTEXT.has(token))
        || isDescriptivePhrase(
          rest, DESCRIPTIVE_GUARD)))
      return "brand";
    return undefined;
  }
  if (signal < 0) return undefined;
  /* Unknown scene prefix + by-first-party tail:
     loop39 B unknown-actor veto above relieves
     a bare unknown subject prefix to stock
     (observatory/velmora-uploaded-by-owner);
     an unknown+media subject still decides by
     the by-actor (observatory-photo-uploaded-
     by-owner owner). */
  const prefixTokens = tokens.slice(0, signal);
  const tailTokens = tokens.slice(signal + 1);
  const tailPrep = tailTokens.findIndex((token) =>
    DESCRIPTIVE_PREPS.has(token));
  const tailActor = tailPrep >= 0
    ? tailTokens.slice(tailPrep + 1)
      .filter((token) => token !== "the"
        && token !== "a" && token !== "an")[0]
    : undefined;
  if (!descriptivePrefixOk(prefixTokens, uploadPrefix)
    && !(tailActor
      && UNKNOWN_SCENE_UPLOAD_ACTORS.has(tailActor)
      && isDescriptivePhrase(
        prefixTokens, DESCRIPTIVE_GUARD, true)))
    return undefined;
  /* Known/first-party prefix + signal disambiguates
     a single unknown scene tail (owner-uploaded-
     observatory); bare uploaded-observatory stays
     ambiguous stock. */
  if (!descriptiveTailOk(
      tokens.slice(signal + 1), "upload", signal > 0))
    return undefined;
  /* Business/company/merchant actor in prefix or
     by-actor position is brand, exactly as
     business-uploaded-photo; as a tail object
     word it is descriptive owner. */
  const tail = tokens.slice(signal + 1);
  const byActor = tail.findIndex((token) =>
    DESCRIPTIVE_PREPS.has(token));
  const actorTokens = byActor >= 0
    ? tail.slice(byActor + 1, byActor + 3) : [];
  if (tokens.slice(0, signal).some((token) =>
        ["business", "company", "merchant"]
          .includes(token))
    || actorTokens.some((token) =>
        ["business", "company", "merchant"]
          .includes(token)))
    return "brand";
  return "owner";
}
function stockAmbiguousGeneratedValue(
  value: string): boolean {
  const tokens = descriptiveTokens(value);
  const canonical = collapsedMediaCanonical(value);
  const generateTokens = [
    "generated", "generate", "generation",
    "generator", ...DESCRIPTIVE_CREATION_VERB_TOKENS];
  const hasAiClaim = tokens.some((token) =>
      token === "ai" || token === "genai"
      || DESCRIPTIVE_PROVIDER.has(token))
    || /^(?:ai(?:generated|created|made|rendered|designed|crafted|produced|illustrated|drawn|painted)|genai)/.test(canonical)
    || /(?:generated|created|made|rendered)by(?:ai|genai)/.test(canonical)
    || canonical.includes("genai")
    || [...GENAI_PROVIDER_CANONICAL_TOKENS].some(
      (provider) => provider.length >= 5
        && canonical.includes(provider));
  if (hasAiClaim) return false;
  if (tokens.includes("stock")
    && tokens.some((token) =>
      generateTokens.includes(token)))
    return true;
  return /(?:stockgenerated|generatedstock|stockcreated|createdstock)/
    .test(canonical);
}
function descriptiveAiValue(value: string): boolean {
  const canonical = collapsedMediaCanonical(value);
  /* Provider canonical prefix + descriptive tail
     segmentation (midjourneyinterior, stable-
     diffusion-interior, dall-e-interior,
     microsoft-designer-interior, flux-interior). */
  const gluedVocab = [
    ...DESCRIPTIVE_MEDIA_TOKENS,
    ...EXPLICIT_UPLOAD_MEDIA_TOKENS,
    ...DESCRIPTIVE_GENERIC,
    ...EXPLICIT_UPLOAD_OWNER_TOKENS,
    ...EXPLICIT_UPLOAD_BRAND_TOKENS,
    /* Loop41 B guard scene prefix glued parity:
       customerserviceaigeneratedphoto /
       socialmediaaigeneratedphoto segment as
       the separated guard scene phrase + ai
       generated claim; the guard reject below
       still relieves a bare guard generate. */
    ...DESCRIPTIVE_GUARD_TOKENS,
    "ai", "genai", "generative", "generated",
    "generate", "generation", "generator",
    "synthetic", "diffusion",
    ...DESCRIPTIVE_CREATION_VERB_TOKENS,
  ];
  const explicitAiSegment =
    /(?:ai|genai)(?:generated|created|made|rendered|designed|crafted|produced)/
      .test(canonical)
    || /(?:generated|created|made|rendered)by(?:ai|genai)/
      .test(canonical);
  /* A guard word used as a segmentation segment
     (unsplash/customer/social/google/library...)
     relieves the glued generate claim unless an
     explicit ai-generated segment is present
     (customerserviceaigeneratedphoto). Guard
     words that are also descriptive scene words
     (shared/executive/family/master/king/queen/
     concierge) segment as scene, not guard. */
  const guardSegmentWords = new Set<string>(
    DESCRIPTIVE_GUARD_TOKENS.filter(
      (token) => !DESCRIPTIVE_MEDIA.has(token)));
  const segmentsWithGuard = (text: string) => {
    const states = Array.from(
      { length: text.length + 1 },
      () => [false, false]);
    states[0]![0] = true;
    for (let i = 0; i < text.length; i++) {
      for (let guard = 0; guard < 2; guard++) {
        if (!states[i]![guard]) continue;
        for (const word of gluedVocab) {
          if (text.startsWith(word, i))
            states[i + word.length]![
              guard || guardSegmentWords.has(word)
                ? 1 : 0] = true;
        }
        const digits = text.slice(i)
          .match(/^[0-9]+/);
        if (digits)
          states[i + digits[0].length]![guard] = true;
      }
    }
    return states[text.length]!;
  };
  const hardReject =
    /(?:usergenerated|handgenerated|homegenerated|customgenerated|selfgenerated)/;
  for (const provider of
      GENAI_PROVIDER_CANONICAL_TOKENS) {
    if (provider.length < 3
      || canonical.length <= provider.length
      || !canonical.startsWith(provider)) continue;
    const rest = canonical.slice(provider.length);
    const restStates = segmentsWithGuard(rest);
    if ((restStates[0]
        || (restStates[1] && explicitAiSegment))
      && !hardReject.test(rest))
      return true;
  }
  /* Glued generate segmentation (generated-
     treatmentimage, clinicgeneratedphoto,
     syntheticinterior, generatedbyaiinterior).
     A creation verb alone (createdinterior) is
     not a generate signal. */
  /* Signal must be a segmentation segment, never
     a substring: detail/chair/painted contain "ai"
     but are not an AI claim. */
  const signalWords = new Set([
    "ai", "genai", "generative", "generated",
    "generate", "generation", "generator",
    "synthetic", "diffusion"]);
  const reachable = Array.from(
    { length: canonical.length + 1 },
    () => [[false, false], [false, false]]);
  reachable[0]![0]![0] = true;
  for (let i = 0; i < canonical.length; i++) {
    for (let has = 0; has < 2; has++) {
      for (let guard = 0; guard < 2; guard++) {
        if (!reachable[i]![has]![guard]) continue;
        for (const word of gluedVocab) {
          if (canonical.startsWith(word, i))
            reachable[i + word.length]![
              has || signalWords.has(word) ? 1 : 0]![
              guard || guardSegmentWords.has(word)
                ? 1 : 0] = true;
        }
        const digits = canonical.slice(i)
          .match(/^[0-9]+/);
        if (digits)
          reachable[i + digits[0].length]![has]![guard]
            = true;
      }
    }
  }
  const endStates = reachable[canonical.length]![1]!;
  if ((endStates[0]
      || (endStates[1] && explicitAiSegment))
    && !/^(?:our|your|we|you|my)(?:ai|genai|generated|created|made|rendered)/
      .test(canonical)
    && !hardReject.test(canonical))
    return true;
  const tokens = descriptiveTokens(value);
  /* Loop37 glued unknown scene (single token
     only): generatedobservatoryimage,
     generatedbyaiobservatory, midjourney-
     observatory, ownergeneratedobservatory. */
  if (tokens.length === 1
    && unknownSceneGluedAiValue(canonical))
    return true;
  if (tokens.length < 2 || tokens.length > 8)
    return false;
  const providerIndex = tokens.findIndex(
    (token) => DESCRIPTIVE_PROVIDER.has(token)
      && !["synthetic", "machinegenerated",
        "digitallygenerated", "computergenerated"]
        .includes(token));
  const hasAiWord = tokens.includes("ai")
    || tokens.includes("genai");
  /* Guard actors relieve a bare generate, never an
     explicit ai/provider generate (midjourney-
     generated-by-visitor ai, generated-by-visitor
     stock); every other guard word still relieves. */
  if (tokens.some((token) =>
      DESCRIPTIVE_AI_GUARD.has(token)
      && !((hasAiWord || providerIndex >= 0)
        && UNKNOWN_SCENE_GUARD_ACTORS.has(token))))
    return false;
  /* Human-actor generate shapes stay stock unless
     an ai/genai/provider claim also governs them
     (user/customer/business/hand-generated-
     interior stock; ai-generated-by-user ai). */
  if (!hasAiWord && providerIndex < 0
    && tokens.some((token) =>
      UNKNOWN_SCENE_HUMAN_PREFIX.has(token))
    && !(tokens[0] === "generated"
      && DESCRIPTIVE_PREPS.has(tokens[1] ?? "")))
    return false;
  const aiPrefix = new Set<string>([
    ...DESCRIPTIVE_MEDIA_TOKENS,
    ...EXPLICIT_UPLOAD_MEDIA_TOKENS,
    ...EXPLICIT_UPLOAD_CONTEXT_TOKENS,
    ...DESCRIPTIVE_GENERIC,
    ...EXPLICIT_UPLOAD_OWNER_TOKENS,
    ...EXPLICIT_UPLOAD_BRAND_TOKENS,
    "ai", "genai", "generative",
    "synthetic", "diffusion", "generate",
    "generation", "generator",
    ...DESCRIPTIVE_CREATION_VERB_TOKENS,
    ...GENAI_PROVIDER_CANONICAL_TOKENS,
  ]);
  const signalTokens = new Set<string>([
    ...EXPLICIT_AI_STRONG_SIGNAL_TOKENS,
    ...EXPLICIT_AI_WEAK_SIGNAL_TOKENS]);
  const signal = tokens.findIndex((token) =>
    signalTokens.has(token));
  if (signal >= 0) {
    /* Known/first-party/provider prefix or an
       explicit ai/synthetic signal disambiguates a
       single unknown scene tail (owner-generated-
       observatory, midjourney-generated-
       observatory, synthetic-observatory); bare
       generated-observatory stays ambiguous stock,
       and user/hand/custom-generated stays stock
       via the human-actor relief above. */
    const explicitSignal = ["ai", "genai",
      "generative", "synthetic", "diffusion"]
      .includes(tokens[signal]!);
    const allowGuardActor = explicitSignal
      || tokens.slice(0, signal).some((token) =>
        token === "ai" || token === "genai"
        || DESCRIPTIVE_PROVIDER.has(token));
    if (descriptivePrefixOk(
        tokens.slice(0, signal), aiPrefix)
      && !(tokens.length === signal + 2
        && UNKNOWN_SCENE_NON_SCENE.has(
          tokens[signal + 1]!))
      && descriptiveTailOk(
        tokens.slice(signal + 1), "ai",
        signal > 0 || explicitSignal,
        allowGuardActor))
      return true;
    /* ai/genai/provider elsewhere in the compound
       still claims with a descriptive tail
       (created-by-ai-interior is handled below;
       interior-ai-generated-view prefix scene). */
    if (!hasAiWord && providerIndex < 0)
      return false;
  }
  if (hasAiWord) {
    const aiIndex = tokens.findIndex((token) =>
      token === "ai" || token === "genai");
    const before = tokens.slice(0, aiIndex);
    const after = tokens.slice(aiIndex + 1);
    const beforeOk = !before.length
      || descriptivePrefixOk(before, aiPrefix)
      /* Unknown scene/provider-name prefix before an
         explicit ai/provider head (velmoraAiPhoto,
         observatory-midjourney-observatory), exactly
         as the separated strong-signal path; guard/
         person prefixes still relieve. */
      || isDescriptivePhrase(
        before, DESCRIPTIVE_AI_GUARD, true)
      || (before.length >= 2
        && DESCRIPTIVE_CREATION_VERBS.has(before[0]!)
        && DESCRIPTIVE_PREPS.has(before[1]!)
        && before.slice(2).every((token) =>
          token === "the" || token === "a"
          || token === "an"));
    if (!beforeOk) return false;
    if (!after.length)
      return !(before.length >= 2
        && DESCRIPTIVE_CREATION_VERBS.has(before[0]!));
    const tail = (DESCRIPTIVE_CREATION_VERBS
        .has(after[0]!)
      || signalTokens.has(after[0]!))
      ? after.slice(1) : after;
    return !tail.length
      || descriptiveTailOk(tail, "ai", true, true);
  }
  if (providerIndex >= 0) {
    const before = tokens.slice(0, providerIndex);
    const after = tokens.slice(providerIndex + 1);
    const beforeOk = !before.length
      || descriptivePrefixOk(before, aiPrefix)
      /* Unknown scene/provider-name prefix before an
         explicit ai/provider head (velmoraAiPhoto,
         observatory-midjourney-observatory), exactly
         as the separated strong-signal path; guard/
         person prefixes still relieve. */
      || isDescriptivePhrase(
        before, DESCRIPTIVE_AI_GUARD, true)
      || (before.length >= 2
        && DESCRIPTIVE_CREATION_VERBS.has(before[0]!)
        && DESCRIPTIVE_PREPS.has(before[1]!)
        && before.slice(2).every((token) =>
          token === "the" || token === "a"
          || token === "an"));
    if (!beforeOk) return false;
    /* Made/created with/by a provider phrase with
       no descriptive tail is caption-like stock
       (loop34 pin); with a descriptive tail it is
       a structured generate compound. */
    if (!after.length)
      return !(before.length >= 2
        && DESCRIPTIVE_CREATION_VERBS.has(before[0]!));
    const tail = (DESCRIPTIVE_CREATION_VERBS
        .has(after[0]!)
      || signalTokens.has(after[0]!))
      ? after.slice(1) : after;
    if (tail.length === 1
      && UNKNOWN_SCENE_NON_SCENE.has(tail[0]!))
      return false;
    return !tail.length
      || descriptiveTailOk(tail, "ai", true, true);
  }
  return false;
}
/* Loop38 B replace grammar (single source for
   SQL 0099 pg_temp.kairo_replace_class): replace
   is actor-gated in every structured field.
   Owner actor + replace signal = owner, brand
   actor = brand, ai/genai/provider/named-provider
   actor (or a generated signal) = ai, precedence
   ai > brand > owner exactly as upload/generate;
   a third-party/unknown actor, a guard/person/
   stock/logo tail or a provided/supplied verb is
   stock. Label heads (source:/provider:/origin:)
   are filler, never the actor. Glued/camel/
   spaced/label forms are one claim. */
const REPLACE_LABEL_HEADS = new Set([
  "source", "provider", "origin", "provenance",
  "credit", "attribution", "type", "kind",
  "value", "name", "media",
]);
function replaceTokenClass(
  tokensIn: string[],
): "owner" | "brand" | "ai" | undefined {
  const tokens = tokensIn;
  /* Label heads (source/provider/origin, mediaSource
     and providerName camel pairs) are known filler
     below; provider only claims ai in actor
     position, so provider: owner-replaced-photo is
     owner while provider-replaced-photo is ai. */
  if (tokens.length < 2 || tokens.length > 8)
    return undefined;
  if (!tokens.some((token) => REPLACE_SIGNALS.has(token)))
    return undefined;
  if (tokens.some((token, i) =>
      (THIRD_PARTY_ACTORS.has(token)
        && token !== "third" && token !== "party")
      || (DESCRIPTIVE_GUARD.has(token)
        && !(token === "party"
          && tokens[i - 1] === "first"))))
    return undefined;
  const hasAiActor = tokens.some((token) =>
      token === "ai" || token === "genai"
      || DESCRIPTIVE_PROVIDER.has(token)
      || token === "generated" || token === "generate")
    /* Provider actor only in actor position, so a
       provider label head never claims ai. */
    || tokens.some((token, i) =>
      (token === "provider" || token === "providers")
      && (REPLACE_SIGNALS.has(tokens[i + 1] ?? "")
        || REPLACE_SIGNALS.has(tokens[i - 1] ?? "")
        || ["by", "with", "from"].includes(
          tokens[i - 1] ?? "")
        || (EXPLICIT_UPLOAD_MEDIA_TOKENS as readonly string[])
          .includes(tokens[i + 1] ?? "")));
  const hasBrandActor = tokens.some((token) =>
    REPLACE_BRAND_ACTORS.has(token));
  const hasOwnerActor = tokens.some((token) =>
      REPLACE_OWNER_ACTORS.has(token))
    || tokens.some((token, i) =>
      (token === "account" && tokens[i + 1] === "owner")
      || (token === "end" && tokens[i + 1] === "user")
      || (token === "first" && tokens[i + 1] === "party")
      || token === "firstparty");
  if (!hasAiActor && !hasBrandActor && !hasOwnerActor)
    return undefined;
  if (!hasAiActor && tokens.some((token) =>
      DESCRIPTIVE_CREATION_VERBS.has(token)))
    return undefined;
  const known = (token: string) =>
    REPLACE_SIGNALS.has(token)
    || REPLACE_OWNER_ACTORS.has(token)
    || REPLACE_BRAND_ACTORS.has(token)
    || REPLACE_AI_ACTORS.has(token)
    || DESCRIPTIVE_PROVIDER.has(token)
    || DESCRIPTIVE_KNOWN.has(token)
    || DESCRIPTIVE_CREATION_VERBS.has(token)
    || DESCRIPTIVE_UPLOAD_SIGNAL.has(token)
    || REPLACE_LABEL_HEADS.has(token)
    || ["generated", "generate", "generation",
      "generator", "by", "with", "from", "via",
      "through", "for", "to", "of", "the", "a",
      "an", "s", "account", "end", "first",
      "party"].includes(token)
    || DESCRIPTIVE_VERSION.test(token);
  const unknown = tokens.filter((token) => !known(token));
  if (unknown.length > 2
      || unknown.some((token) => token.length < 3
        || (PERSON_NAME.has(token)
          && !DESCRIPTIVE_MEDIA.has(token))))
    return undefined;
  return hasAiActor ? "ai"
    : hasBrandActor ? "brand" : "owner";
}
function replaceTailOk(tail: string): boolean {
  if (!tail) return true;
  if (thirdPartyGluedWord(tail)) return false;
  if (segmentsIntoVocab(tail, [
      ...DESCRIPTIVE_MEDIA_TOKENS,
      ...EXPLICIT_UPLOAD_MEDIA_TOKENS,
      ...EXPLICIT_UPLOAD_CONTEXT_TOKENS,
      ...DESCRIPTIVE_GENERIC,
      ...EXPLICIT_UPLOAD_OWNER_TOKENS,
      ...EXPLICIT_UPLOAD_BRAND_TOKENS]))
    return true;
  return unknownSceneWord(tail, DESCRIPTIVE_GUARD);
}
function replacePrefixOk(prefix: string): boolean {
  if (!prefix) return true;
  if (thirdPartyGluedWord(prefix)) return false;
  if (segmentsIntoVocab(prefix, [
      ...DESCRIPTIVE_MEDIA_TOKENS,
      ...EXPLICIT_UPLOAD_MEDIA_TOKENS,
      ...EXPLICIT_UPLOAD_CONTEXT_TOKENS,
      ...DESCRIPTIVE_GENERIC,
      ...EXPLICIT_UPLOAD_OWNER_TOKENS,
      ...EXPLICIT_UPLOAD_BRAND_TOKENS,
      "source", "provider", "origin", "mediasource",
      "providername"]))
    return true;
  return unknownSceneWord(prefix, DESCRIPTIVE_GUARD);
}
const REPLACE_SIGNAL_ALT = [...REPLACE_SIGNALS]
  .sort((a, b) => b.length - a.length).join("|");
const REPLACE_MEDIA_ALT = [
  "photograph", "photo", "image", "picture",
  "media", "asset", "visual", "artwork", "video",
  "file",
].join("|");
function gluedReplaceClass(
  canonicalIn: string,
): "owner" | "brand" | "ai" | undefined {
  if (thirdPartyActorValue(canonicalIn))
    return undefined;
  let canonical = canonicalIn;
  for (const label of ["mediasource", "providername",
      "source", "provider", "origin"]) {
    if (!canonical.startsWith(label)) continue;
    const rest = canonical.slice(label.length);
    if (!REPLACE_SIGNAL_TOKENS.some((signal) =>
        rest.includes(signal))) continue;
    /* A glued provider head is the ai actor itself
       (providerreplacedphoto), never a label to
       strip, unless an owner/brand actor follows
       (providerownerreplacedphoto). */
    if (label === "provider"
        && !/^(?:owners|owner|users|user|admin|brand|business|company|merchant)/.test(rest)
        && !new RegExp(
          `^(?:${REPLACE_SIGNAL_ALT})(?:by|with|from)`
          + `(?:owners|owner|users|user|admin|brand|business|company|merchant)`)
          .test(rest))
      continue;
    canonical = rest;
  }
  const groups: Array<[
    "owner" | "brand" | "ai", readonly string[]]> = [
    ["ai", [...REPLACE_AI_ACTOR_TOKENS,
      ...GENAI_PROVIDER_CANONICAL_TOKENS
        .filter((token) => token.length >= 3)]],
    ["brand", REPLACE_BRAND_ACTOR_TOKENS],
    ["owner", REPLACE_OWNER_ACTOR_TOKENS],
  ];
  const found = new Set<string>();
  for (const [cls, actors] of groups) {
    for (const actor of actors) {
      const actorFirst = canonical.match(new RegExp(
        `^([a-z]*?)(${actor})(?:${REPLACE_MEDIA_ALT})?`
        + `(${REPLACE_SIGNAL_ALT})([a-z0-9]*)$`));
      if (actorFirst
          && replacePrefixOk(actorFirst[1]!)
          && replaceTailOk(actorFirst[4]!))
        found.add(cls);
      const signalFirst = canonical.match(new RegExp(
        `^([a-z]*?)(${REPLACE_SIGNAL_ALT})`
        + `(?:by|with|from)?(${actor})([a-z0-9]*)$`));
      if (signalFirst
          && replacePrefixOk(signalFirst[1]!)
          && replaceTailOk(signalFirst[4]!))
        found.add(cls);
    }
  }
  return found.has("ai") ? "ai"
    : found.has("brand") ? "brand"
    : found.has("owner") ? "owner" : undefined;
}
function replaceClass(
  value: string,
): "owner" | "brand" | "ai" | undefined {
  if (thirdPartyActorValue(value)) return undefined;
  const tokens = descriptiveTokens(value);
  const tokenClass = replaceTokenClass(tokens);
  if (tokenClass) return tokenClass;
  /* Provider creation symmetry: provider-created-
     photo / created-by-provider-observatory is ai
     exactly as provider-generated / generated-by-
     provider; owner/brand/partner-created stays
     stock (creation verb alone is not a claim). */
  if (tokens.some((token) =>
        token === "provider" || token === "providers")
      && tokens.some((token) =>
        DESCRIPTIVE_CREATION_VERBS.has(token))) {
    const mapped = tokens.map((token) =>
      DESCRIPTIVE_CREATION_VERBS.has(token)
        ? "replaced" : token);
    if (replaceTokenClass(mapped) === "ai")
      return "ai";
  }
  if (tokens.length === 1) {
    const canonical = collapsedMediaCanonical(value);
    const glued = gluedReplaceClass(canonical);
    if (glued) return glued;
    if (canonical.includes("provider")) {
      for (const verb of DESCRIPTIVE_CREATION_VERB_TOKENS) {
        if (canonical.includes(verb)
            && gluedReplaceClass(
              canonical.replace(verb, "replaced")) === "ai")
          return "ai";
      }
    }
  }
  return undefined;
}
/* Bare third-party generate / third-party replace
   stock gate for the AI predicate: an explicit
   ai/provider generate claim is exempt (loop37),
   a replace compound is not -- the replacing
   actor decides, so partner-replaced-by-ai and
   midjourney-replaced-by-partner stay stock while
   ai/midjourney-generated-by-partner stays ai. */
function thirdPartyStockAiValue(value: string): boolean {
  if (!thirdPartyActorValue(value)) return false;
  const tokens = descriptiveTokens(value);
  const canonical = collapsedMediaCanonical(value);
  const generateTokens = [
    "generated", "generate", "generation",
    "generator", ...DESCRIPTIVE_CREATION_VERB_TOKENS];
  const hasReplace = tokens.some((token) =>
      REPLACE_SIGNALS.has(token))
    || new RegExp(
      `(?:${THIRD_PARTY_ACTOR_ALT})`
      + `(?:${REPLACE_SIGNAL_ALT})`
      + `|(?:${REPLACE_SIGNAL_ALT})(?:by|with|from)`
      + `(?:${THIRD_PARTY_ACTOR_ALT})`).test(canonical);
  const hasGenerate = tokens.some((token) =>
      generateTokens.includes(token))
    || new RegExp(
      `(?:${THIRD_PARTY_ACTOR_ALT})`
      + `(?:generated|created|made|rendered)`
      + `|(?:generated|created|made|rendered)by`
      + `(?:${THIRD_PARTY_ACTOR_ALT})`).test(canonical);
  if (!hasReplace && !hasGenerate) return false;
  const explicitGenerate = (
      tokens.some((token) => token === "ai"
        || token === "genai" || token === "generative"
        || token === "synthetic" || token === "diffusion"
        || DESCRIPTIVE_PROVIDER.has(token))
      && tokens.some((token) =>
        generateTokens.includes(token)))
    || /(?:ai|genai)(?:generated|created|made|rendered)/
      .test(canonical)
    || /(?:generated|created|made|rendered)by(?:ai|genai)/
      .test(canonical)
    || GENAI_PROVIDER_CANONICAL_TOKENS.some((provider) =>
      provider.length >= 3
      && (canonical.includes(`${provider}generated`)
        || canonical.includes(`${provider}created`)
        || canonical.includes(`generatedby${provider}`)
        || canonical.includes(`createdby${provider}`)));
  if (hasReplace) return !explicitGenerate;
  const explicitAi = tokens.some((token) =>
      token === "ai" || token === "genai"
      || token === "generative" || token === "synthetic"
      || token === "diffusion"
      || DESCRIPTIVE_PROVIDER.has(token))
    || explicitGenerate;
  return !explicitAi;
}
/* Loop39 B unknown-actor position grammar (single
   source for SQL 0100 pg_temp.kairo_unknown_actor_
   stock): an unknown named/role actor in ACTOR
   position is stock, never owner/brand/ai, even
   beside an explicit owner/brand/ai word --
   replaced/uploaded-by-<unknown>, <unknown>-
   replaced/uploaded/replacement, swap by/with
   <unknown>, owner/brand/ai/provider-replaced-by-
   <unknown>, <unknown>-replaced-by-owner/ai,
   <unknown>-brand-asset, role actors (concierge/
   stylist/editor/family/master/...) in actor
   position, glued/camel/spaced/label alike.
   Position decides, not a name list: a fresh
   unknown word is an actor only where grammar
   puts an actor (subject prefix before a
   replace/upload/creation signal or brand head,
   or the by/with/from/via/through tail of one);
   the same word in scene position keeps its
   class (uploaded-<scene>-photo, owner-uploaded-
   <scene>, uploaded-by-owner-<scene>, replaced-
   <scene>-by-owner, brand-asset-<scene>, a
   descriptive prefix clinic-uploaded-photo, a
   descriptive by-tail uploaded-by-clinic, an
   unknown+media subject observatory-photo-
   uploaded-by-owner, a role scene phrase
   family-room-uploaded-photo). A pure explicit
   owner/brand/ai replace/upload is untouched,
   and an explicit ai/provider GENERATE keeps ai
   with a guard/unknown tail (ai/midjourney-
   generated-by-<unknown>, loop37/38) while a
   bare generated-by-<unknown/role> is stock. */
const UNKNOWN_ACTOR_EXPLICIT = new Set<string>([
  ...REPLACE_OWNER_ACTOR_TOKENS,
  ...REPLACE_BRAND_ACTOR_TOKENS,
  ...REPLACE_AI_ACTOR_TOKENS,
  ...EXPLICIT_UPLOAD_OWNER_TOKENS,
  "phone", "camera", "device", "mobile",
  "desktop", "computer", "account", "end",
  "first", "generated", "generate", "generative",
  "synthetic", "diffusion",
]);
const UNKNOWN_ACTOR_KNOWN = new Set<string>([
  ...DESCRIPTIVE_MEDIA_TOKENS,
  ...EXPLICIT_UPLOAD_MEDIA_TOKENS,
  ...EXPLICIT_UPLOAD_CONTEXT_TOKENS,
  ...EXPLICIT_BRAND_CONTEXT_TOKENS,
  ...DESCRIPTIVE_GENERIC,
  ...EXPLICIT_UPLOAD_OWNER_TOKENS,
  ...EXPLICIT_UPLOAD_BRAND_TOKENS,
  ...EXPLICIT_UPLOAD_SIGNAL_TOKENS,
  ...REPLACE_SIGNAL_TOKENS,
  ...DESCRIPTIVE_CREATION_VERB_TOKENS,
  "source", "provider", "providers", "origin",
  "provenance", "credit", "attribution", "type",
  "kind", "value", "name", "media", "stock",
  "licensed", "sample", "template", "placeholder",
  "logo", "by", "with", "from", "via", "through",
  "using", "for", "to", "of", "the", "a", "an",
  "account", "end", "first", "party",
]);
const UNKNOWN_ACTOR_SIGNALS = new Set<string>([
  ...REPLACE_SIGNAL_TOKENS,
  ...EXPLICIT_UPLOAD_SIGNAL_TOKENS,
  ...DESCRIPTIVE_CREATION_VERB_TOKENS,
]);
const UNKNOWN_ACTOR_PREPS = new Set([
  "by", "with", "from", "via", "through",
]);
function unknownActorExplicitToken(
  token: string): boolean {
  return UNKNOWN_ACTOR_EXPLICIT.has(token)
    || DESCRIPTIVE_PROVIDER.has(token);
}
/* Role + descriptive noun is a scene phrase, not
   an actor (family-room, master-suite, concierge-
   desk); role + media noun is an actor with its
   photo (concierge-photo-uploaded-by-owner). */
function unknownActorRolePhrase(
  tokens: string[], i: number): boolean {
  return UNKNOWN_ACTOR_ROLES.has(tokens[i] ?? "")
    && DESCRIPTIVE_MEDIA.has(tokens[i + 1] ?? "")
    && !(EXPLICIT_UPLOAD_MEDIA_TOKENS as readonly string[])
      .includes(tokens[i + 1] ?? "");
}
/* Glued known-word segmentation with no
   single-letter segment (xai is not x + ai,
   ownerx is not owner + x). */
const UNKNOWN_ACTOR_KNOWN_BY_LETTER = new Map<
  string, string[]>();
for (const token of UNKNOWN_ACTOR_KNOWN) {
  if (token.length < 2) continue;
  const list = UNKNOWN_ACTOR_KNOWN_BY_LETTER
    .get(token[0]!) ?? [];
  list.push(token);
  UNKNOWN_ACTOR_KNOWN_BY_LETTER.set(token[0]!, list);
}
const UNKNOWN_ACTOR_ROLES_SORTED =
  [...UNKNOWN_ACTOR_ROLE_TOKENS]
    .sort((a, b) => b.length - a.length);
const HYPHEN_ROLE_HEADS_SORTED =
  [...HYPHEN_ROLE_HEADS]
    .sort((a, b) => b.length - a.length);
const UNKNOWN_ACTOR_EXPLICIT_SORTED =
  [...UNKNOWN_ACTOR_EXPLICIT,
    "accountowner", "enduser", "firstparty"]
    .sort((a, b) => b.length - a.length);
function unknownActorSegmentsKnown(
  word: string): boolean {
  const reachable = new Array<boolean>(
    word.length + 1).fill(false);
  reachable[0] = true;
  for (let i = 0; i < word.length; i++) {
    if (!reachable[i]) continue;
    for (const token of UNKNOWN_ACTOR_KNOWN_BY_LETTER
        .get(word[i]!) ?? []) {
      if (word.startsWith(token, i))
        reachable[i + token.length] = true;
    }
    const digits = word.slice(i).match(/^[0-9]+/);
    if (digits)
      reachable[i + digits[0].length] = true;
  }
  return reachable[word.length]!;
}
const UNKNOWN_ACTOR_STRONG = new Set([
  "owner", "owners", "user", "users", "admin",
  "operator", "proprietor", "accountholder",
  "enduser", "firstparty", "accountowner",
  "our", "your", "my", "self", "manually",
  "brand", "business", "company", "merchant",
  "ai", "genai", "provider", "providers",
  "phone", "camera", "device", "mobile",
  "desktop", "computer", "generated", "generate",
  "generative", "synthetic", "diffusion",
]);
/* Explicit glued actor boundary: a strong actor
   may carry an unknown scene tail (owner<scene>,
   ai<scene>), a weak actor word may not swallow
   an unknown word (accountant is not account,
   director is not direct, endeavour is not end,
   ownerx/aisha person tails never claim). */
function unknownActorGluedExplicitOk(
  word: string): boolean {
  if (PERSON_NAME.has(word)) return false;
  const actors = UNKNOWN_ACTOR_EXPLICIT_SORTED;
  for (const actor of actors) {
    const bare = word.startsWith("the")
      && word.length > actor.length + 3
      ? word.slice(3) : word;
    if (!bare.startsWith(actor)) continue;
    const rest = bare.slice(actor.length);
    if (!rest) return true;
    if (PERSON_NAME.has(rest)) return false;
    if (UNKNOWN_ACTOR_STRONG.has(actor))
      return rest.length >= 3
        || unknownActorSegmentsKnown(rest);
    return unknownActorSegmentsKnown(rest);
  }
  return false;
}
function unknownActorGluedTailOk(
  tail: string, allowModel = false): boolean {
  if (!tail) return true;
  /* AI-model shape: generatedbymodel ai, while
     replacedbymodel / modelbrandasset stock. */
  if (allowModel
      && (tail === "model" || tail === "models"
        || tail.startsWith("modelphoto")
        || tail.startsWith("modelimage")))
    return true;
  const role = UNKNOWN_ACTOR_ROLES_SORTED
    .find((token) => tail.startsWith(token));
  if (role) {
    const rest = tail.slice(role.length);
    /* familyroom / conciergedesk scene phrase. */
    return rest.length >= 3
      && segmentsIntoVocab(rest, [
        ...DESCRIPTIVE_MEDIA_TOKENS])
      && !(EXPLICIT_UPLOAD_MEDIA_TOKENS as readonly string[])
        .includes(rest);
  }
  if (unknownActorGluedExplicitOk(tail))
    return true;
  for (const provider of GENAI_PROVIDER_CANONICAL_TOKENS) {
    if (provider.length >= 3
        && tail.startsWith(provider)) return true;
  }
  return unknownActorSegmentsKnown(tail);
}
function unknownActorGluedStock(
  canonical: string): boolean {
  const signals = [
    ...REPLACE_SIGNAL_TOKENS,
    ...EXPLICIT_UPLOAD_SIGNAL_TOKENS,
    ...DESCRIPTIVE_CREATION_VERB_TOKENS,
    "generated", "generate",
  ].sort((a, b) => b.length - a.length);
  /* by/with/from/via/through tail of a signal:
     aireplacedby<unknown>, owneruploadedby<role>,
     generatedby<role> stock; replacedbyowner,
     uploadedbyclinic, aigeneratedby<unknown>
     (explicit generate) keep their class. */
  for (const signal of signals) {
    let at = canonical.indexOf(signal);
    while (at >= 0) {
      const rest = canonical.slice(at + signal.length);
      const prep = ["through", "from", "with",
        "via", "by"].find((p) => rest.startsWith(p));
      if (prep) {
        const tail = rest.slice(prep.length);
        const generateOnly = signal === "generated"
          || signal === "generate";
        const before = canonical.slice(0, at);
        const explicitGenerate = generateOnly
          && (/^(?:ai|genai|provider|providers)/.test(before)
            || /(?:ai|genai)$/.test(before)
            || GENAI_PROVIDER_CANONICAL_TOKENS.some(
              (provider) => provider.length >= 3
                && before.endsWith(provider)));
        if (!explicitGenerate
            && !unknownActorGluedTailOk(
              tail, generateOnly)) {
          /* Place tail: uploadedfrom<unknown>photo. */
          const place = (prep === "from"
              || prep === "via")
            && (EXPLICIT_UPLOAD_MEDIA_TOKENS as readonly string[])
              .some((media) => tail.length > media.length + 2
                && tail.endsWith(media));
          if (!place) return true;
        }
      }
      at = canonical.indexOf(signal, at + 1);
    }
  }
  /* brand-asset-by-<unknown> glued. */
  const brandBy = canonical.match(
    /^brand(?:asset|assets|library|gallery|photo|image|media)?by([a-z0-9]+)$/);
  if (brandBy && !unknownActorGluedTailOk(brandBy[1]!))
    return true;
  /* Subject prefix before the first replace/
     upload/creation signal or brand head (role
     prefix also before a generate signal):
     <unknown>replacedbyowner, neighbourreplaced-
     photo (our is not a subject), aisha- replaced
     glued (person name), conciergeuploadedphoto
     stock; clinicuploadedphoto, owneruploaded-
     observatory, observatoryphotouploadedbyowner,
     familyroomuploadedphoto keep their class. */
  let cut = -1;
  let cutSignal = "";
  for (const signal of [...signals, "brand"]) {
    const at = canonical.indexOf(signal);
    if (at > 0 && (cut < 0 || at < cut
        || (at === cut
          && signal.length > cutSignal.length))) {
      cut = at;
      cutSignal = signal;
    }
  }
  if (cut <= 0) return false;
  const prefix = canonical.slice(0, cut);
  const generateOnly = cutSignal === "generated"
    || cutSignal === "generate";
  /* Longest head whose rest is a valid actor/
     scene tail wins: customerserviceai is
     customer + service + ai (scene prefix),
     never customers + erviceai. */
  const roleCandidates = HYPHEN_ROLE_HEADS_SORTED
    .filter((token) => prefix.startsWith(token));
  const role = roleCandidates.find((token) => {
    const rest = prefix.slice(token.length);
    if (!rest) return true;
    if ((EXPLICIT_UPLOAD_MEDIA_TOKENS as readonly string[])
        .includes(rest)) return true;
    const sceneRest = rest.endsWith("genai")
      ? rest.slice(0, -5)
      : rest.endsWith("ai") ? rest.slice(0, -2)
      : rest;
    return sceneRest.length >= 3
      && segmentsIntoVocab(sceneRest, [
        ...DESCRIPTIVE_MEDIA_TOKENS,
        "media", "content"]);
  }) ?? roleCandidates[0];
  if (role) {
    if (generateOnly
        && (role === "model" || role === "models"))
      return false;
    const rest = prefix.slice(role.length);
    if (!rest) return true;
    if ((EXPLICIT_UPLOAD_MEDIA_TOKENS as readonly string[])
        .includes(rest)) return true;
    /* Scene phrase prefix (familyroom,
       manageroffice, customerservice) and
       scene prefix + ai head (managerofficeai-
       generated, customerserviceai-generated,
       teamroomai-generated) keep their class;
       actor + media noun (managerphotoai-
       generated) is stock. */
    const sceneRest = rest.endsWith("genai")
      ? rest.slice(0, -5)
      : rest.endsWith("ai") ? rest.slice(0, -2)
      : rest;
    if (sceneRest !== rest
        && ["photo", "photos", "image", "images",
          "picture", "pictures", "asset", "assets",
          "visual", "visuals", "artwork", "video",
          "videos", "file", "files"]
          .includes(sceneRest))
      return true;
    return !(sceneRest.length >= 3
      && segmentsIntoVocab(sceneRest, [
        ...DESCRIPTIVE_MEDIA_TOKENS,
        "media", "content"]));
  }
  if (generateOnly) return false;
  if (PERSON_NAME.has(prefix)) return true;
  if (unknownActorSegmentsKnown(prefix)) {
    /* Descriptive subject + replace signal is
       stock exactly as separated clinic-replaced-
       photo; harbour/labour/colour glued must not
       re-parse our as the actor. A by/with
       explicit tail, a media/label subject, or a
       descriptive + explicit subject (clinicowner)
       keeps its class. */
    if (REPLACE_SIGNALS.has(cutSignal)) {
      const after = canonical.slice(
        cut + cutSignal.length);
      const prepTail = after.match(
        /^(?:by|with)([a-z0-9]+)$/);
      if (prepTail
          && unknownActorGluedTailOk(prepTail[1]!))
        return false;
      if ((EXPLICIT_UPLOAD_MEDIA_TOKENS as readonly string[])
          .includes(prefix)) return false;
      if (["source", "provider", "origin",
          "mediasource", "providername"]
          .includes(prefix)) return false;
      const explicitEnd = [...UNKNOWN_ACTOR_STRONG]
        .sort((a, b) => b.length - a.length)
        .find((actor) => prefix.length > actor.length
          && prefix.endsWith(actor)
          && segmentsIntoVocab(
            prefix.slice(0, -actor.length), [
              ...DESCRIPTIVE_MEDIA_TOKENS,
              ...EXPLICIT_UPLOAD_MEDIA_TOKENS,
              "source", "provider", "origin",
              "mediasource", "providername"]));
      if (explicitEnd) return false;
      if (unknownActorGluedExplicitOk(prefix))
        return false;
      return true;
    }
    return false;
  }
  /* Explicit actor + unknown scene subject
     (ownerobservatoryreplacedphoto), with the
     glued boundary above (endeavour, ownerx,
     aisha never claim). */
  if (unknownActorGluedExplicitOk(prefix)
      && !UNKNOWN_ACTOR_ROLES.has(prefix))
    return false;
  for (const provider of GENAI_PROVIDER_CANONICAL_TOKENS) {
    if (provider.length >= 3
        && prefix.startsWith(provider)) return false;
  }
  /* Unknown + media subject (observatoryphoto). */
  if ((EXPLICIT_UPLOAD_MEDIA_TOKENS as readonly string[])
      .some((media) => prefix.length > media.length + 2
        && prefix.endsWith(media)))
    return false;
  return true;
}
/* Loop42 B structural unlisted-compound actor
   grammar (see UNLISTED_HYPHEN_ACTOR_* lists):
   position + an unknown token inside a
   multi-token compound decides, never a role
   list. Mirrored token-for-token in SQL 0102
   pg_temp.kairo_unlisted_hyphen_actor_stock. */
const UNLISTED_ACTOR_SIGNALS = new Set<string>(
  UNLISTED_HYPHEN_ACTOR_SIGNAL_TOKENS);
const UNLISTED_ACTOR_PREPS = new Set<string>(
  UNLISTED_HYPHEN_ACTOR_PREP_TOKENS);
const UNLISTED_ACTOR_EXPLICIT = new Set<string>(
  UNLISTED_HYPHEN_ACTOR_EXPLICIT_TOKENS);
const UNLISTED_ACTOR_SCENE_KNOWN = new Set<string>([
  ...UNKNOWN_ACTOR_KNOWN, ...DESCRIPTIVE_GUARD_TOKENS,
  ...HYPHEN_ROLE_HEADS,
]);
const UNLISTED_ACTOR_MEDIA = new Set<string>(
  EXPLICIT_UPLOAD_MEDIA_TOKENS);
const UNLISTED_ACTOR_GENERATE = new Set<string>([
  "generated", "generate",
  ...DESCRIPTIVE_CREATION_VERB_TOKENS,
]);
const UNLISTED_ACTOR_SCENE_VOCAB =
  [...UNLISTED_ACTOR_SCENE_KNOWN]
    .filter((token) => token.length >= 2);
const UNLISTED_ACTOR_HARD_SIGNAL = new Set<string>([
  ...EXPLICIT_UPLOAD_SIGNAL_TOKENS,
  ...REPLACE_SIGNAL_TOKENS, "provided", "supplied",
]);
function unlistedActorCompound(spanIn: string[]): boolean {
  let span = spanIn;
  while (span.length && ["the", "a", "an"]
      .includes(span[0]!)) span = span.slice(1);
  /* Actor + media noun is still the actor
     (wellness-barber-photo-uploaded-by-owner);
     a single unknown + media stays scene. */
  while (span.length > 1
      && UNLISTED_ACTOR_MEDIA.has(span.at(-1)!))
    span = span.slice(0, -1);
  if (span.length < 2 || span.length > 6)
    return false;
  if (span.some((token) =>
      UNLISTED_ACTOR_EXPLICIT.has(token)
      || UNLISTED_ACTOR_SIGNALS.has(token)
      || UNLISTED_ACTOR_PREPS.has(token)
      || DESCRIPTIVE_PROVIDER.has(token)
      || HYPHEN_ROLE_MODIFIER_EXCLUDE.has(token)
      || DESCRIPTIVE_VERSION.test(token)))
    return false;
  return span.some((token) => token.length >= 3
    && !UNLISTED_ACTOR_SCENE_KNOWN.has(token));
}
function unlistedHyphenActorStockValue(
  value: string): boolean {
  const tokens = descriptiveTokens(value);
  if (tokens.length === 1) {
    /* Glued subject compound before a generate/
       creation signal with an explicit ai tail
       (wellnessbarbergeneratedbyai,
       clinicobservatorycreatedbyai,
       zorvanevelmorageneratedbyai): compound
       evidence is a known scene segment beside
       an unknown remainder, or a long unknown
       subject; a scene-segmentable prefix
       (familyroom, customerservice) and a
       single unknown provider/scene word
       (velmora, observatory) keep their class.
       Other glued actor shapes already stock
       via unknownActorGluedStock. */
    const canon = collapsedMediaCanonical(value);
    const sceneVocab = UNLISTED_ACTOR_SCENE_VOCAB;
    for (const signal of [...UNLISTED_ACTOR_GENERATE]
        .sort((a, b) => b.length - a.length)) {
      const at = canon.indexOf(signal);
      if (at <= 0) continue;
      const tail = canon.slice(at + signal.length);
      if (!/^(?:by(?:ai|genai|provider|providers)|photo|image|picture|media|asset|visual|artwork|video|file)?$/
          .test(tail)
          && !/^by(?:ai|genai)/.test(tail))
        continue;
      const prefix = canon.slice(0, at);
      if (segmentsIntoVocab(prefix, sceneVocab))
        continue;
      if (UNLISTED_ACTOR_EXPLICIT.has(prefix)
          || DESCRIPTIVE_PROVIDER.has(prefix)
          || PERSON_NAME.has(prefix))
        continue;
      const knownSegment = sceneVocab.some((token) =>
        token.length >= 3
        && ((prefix.startsWith(token)
              && prefix.length - token.length >= 3)
          || (prefix.endsWith(token)
              && prefix.length - token.length >= 3)));
      if (knownSegment || prefix.length >= 13)
        return true;
    }
    return false;
  }
  /* Prep actor tail: <signal/brand/media> by/
     with/from/via/through/using <compound>. */
  for (let i = 0; i < tokens.length; i++) {
    if (!UNLISTED_ACTOR_PREPS.has(tokens[i]!))
      continue;
    const before = tokens.slice(0, i);
    if (!before.some((token) =>
        UNLISTED_ACTOR_SIGNALS.has(token)
        || token === "brand"
        || UNLISTED_ACTOR_MEDIA.has(token)))
      continue;
    /* Explicit ai/provider generate/creation
       guard tail and ai-photo-by-<compound>
       keep ai; a hard upload/replace/swap/
       provided signal anywhere before the prep
       is actor-gated stock. */
    const hard = before.some((token) =>
      UNLISTED_ACTOR_HARD_SIGNAL.has(token));
    if (!hard && before.some((token) =>
        token === "ai" || token === "genai"
        || token === "provider"
        || token === "providers"
        || DESCRIPTIVE_PROVIDER.has(token))
        && (before.some((token) =>
            token === "generated" || token === "generate")
          || before.some((token) =>
            UNLISTED_ACTOR_MEDIA.has(token))))
      continue;
    let end = i + 1;
    while (end < tokens.length
        && !UNLISTED_ACTOR_EXPLICIT.has(tokens[end]!)
        && !UNLISTED_ACTOR_SIGNALS.has(tokens[end]!)
        && !UNLISTED_ACTOR_PREPS.has(tokens[end]!)
        && !DESCRIPTIVE_PROVIDER.has(tokens[end]!))
      end++;
    if (unlistedActorCompound(
        tokens.slice(i + 1, end)))
      return true;
  }
  /* Subject compound before the first signal,
     brand head, explicit + signal, or media +
     prep boundary. */
  for (let j = 1; j < tokens.length; j++) {
    const token = tokens[j]!;
    const boundary = UNLISTED_ACTOR_SIGNALS.has(token)
      || token === "brand"
      || (UNLISTED_ACTOR_EXPLICIT.has(token)
        && (UNLISTED_ACTOR_SIGNALS.has(tokens[j + 1] ?? "")
          || DESCRIPTIVE_PROVIDER.has(tokens[j + 1] ?? "")
          || tokens[j + 1] === "brand"))
      || (DESCRIPTIVE_PROVIDER.has(token)
        && UNLISTED_ACTOR_SIGNALS.has(tokens[j + 1] ?? ""))
      || (UNLISTED_ACTOR_MEDIA.has(token)
        && UNLISTED_ACTOR_PREPS.has(tokens[j + 1] ?? ""));
    if (!boundary) continue;
    if (unlistedActorCompound(tokens.slice(0, j)))
      return true;
    break;
  }
  /* Brand infix: brand-<compound>-asset. */
  if (["brand", "business", "company", "merchant"]
      .includes(tokens[0] ?? "")) {
    for (let k = 2; k < tokens.length; k++) {
      if (["asset", "assets", "library", "gallery"]
          .includes(tokens[k]!)
          && unlistedActorCompound(tokens.slice(1, k)))
        return true;
    }
  }
  return false;
}
const UNKNOWN_ACTOR_CACHE = new Map<string, boolean>();
function unknownActorStockValue(value: string): boolean {
  const cached = UNKNOWN_ACTOR_CACHE.get(value);
  if (cached !== undefined) return cached;
  const result = unknownActorStockUncached(value);
  if (UNKNOWN_ACTOR_CACHE.size > 5000)
    UNKNOWN_ACTOR_CACHE.clear();
  UNKNOWN_ACTOR_CACHE.set(value, result);
  return result;
}
function unknownActorStockUncached(
  value: string): boolean {
  /* Loop42 B: unlisted hyphenated compound in
     actor position is stock beside any
     explicit owner/brand/ai word. */
  if (unlistedHyphenActorStockValue(value))
    return true;
  const tokens = descriptiveTokens(value);
  if (!tokens.length) return false;
  if (tokens.length === 1) {
    return unknownActorGluedStock(
      collapsedMediaCanonical(value));
  }
  /* by/with/from/via/through actor tail. */
  for (let i = 0; i < tokens.length; i++) {
    if (!UNKNOWN_ACTOR_PREPS.has(tokens[i]!)) continue;
    const before = tokens.slice(0, i);
    const hasSignal = before.some((token) =>
      UNKNOWN_ACTOR_SIGNALS.has(token));
    const hasGenerate = before.some((token) =>
      token === "generated" || token === "generate");
    if (!hasSignal && !hasGenerate
        && !before.includes("brand")) continue;
    let actorAt = i + 1;
    while (["the", "a", "an"].includes(
        tokens[actorAt] ?? "")) actorAt++;
    const actor = tokens[actorAt];
    if (!actor) continue;
    if (unknownActorExplicitToken(actor)) continue;
    /* AI-model shape: generated-by-model ai. */
    if ((actor === "model" || actor === "models")
        && hasGenerate && !hasSignal
        && !before.includes("brand")) continue;
    if (unknownActorRolePhrase(tokens, actorAt))
      continue;
    if (!UNKNOWN_ACTOR_ROLES.has(actor)
        && UNKNOWN_ACTOR_KNOWN.has(actor)) continue;
    /* Place tail: uploaded-from-<unknown>-photo. */
    if ((tokens[i] === "from" || tokens[i] === "via")
        && !UNKNOWN_ACTOR_ROLES.has(actor)
        && tokens.length - actorAt >= 2
        && tokens.slice(actorAt + 1).some((token) =>
          (EXPLICIT_UPLOAD_MEDIA_TOKENS as readonly string[])
            .includes(token)
          || DESCRIPTIVE_MEDIA.has(token)))
      continue;
    /* Explicit ai/provider generate guard tail:
       ai/midjourney-generated-by-<unknown> ai;
       a replace/upload/creation signal anywhere
       before the prep, or a bare generate, is
       stock (ai-replaced-by-<unknown>,
       generated-by-<unknown>-ai). */
    if (hasGenerate && !hasSignal
        && !before.includes("brand")) {
      const generateAt = before.findIndex((token) =>
        token === "generated" || token === "generate");
      if (before.slice(0, generateAt).some((token) =>
          token === "ai" || token === "genai"
          || token === "provider"
          || token === "providers"
          || DESCRIPTIVE_PROVIDER.has(token)))
        continue;
    }
    return true;
  }
  /* Subject prefix: first token is the actor. */
  const first = tokens[0]!;
  const hasSignal = tokens.some((token) =>
    UNKNOWN_ACTOR_SIGNALS.has(token));
  const hasGenerate = tokens.some((token) =>
    token === "generated" || token === "generate");
  if (UNKNOWN_ACTOR_ROLES.has(first)) {
    /* AI-model shape: model-generated-photo ai;
       model-replaced/uploaded/brand stock. */
    if ((first === "model" || first === "models")
        && !hasSignal && !tokens.includes("brand"))
      return false;
    if ((hasSignal || hasGenerate
        || tokens.includes("brand"))
        && !unknownActorRolePhrase(tokens, 0))
      return true;
    return false;
  }
  /* Loop41 B guard-head subject actor:
     manager/customer/team-generated-by-ai and
     manager-ai-generated-photo are stock
     exactly as concierge-generated-by-ai;
     a guard scene phrase prefix (customer-
     service-ai-generated, manager-office-
     generated-by-ai, social-media-ai-
     generated) keeps its ai class. */
  if (HYPHEN_ROLE_GUARD_HEADS.has(first)) {
    const second = tokens[1] ?? "";
    const scenePhrase = DESCRIPTIVE_MEDIA.has(second)
      || second === "media" || second === "content";
    if (scenePhrase && hasGenerate
        && tokens.some((token) => token === "ai"
          || token === "genai"
          || DESCRIPTIVE_PROVIDER.has(token)))
      return false;
    if (hasSignal || hasGenerate
        || tokens.includes("brand"))
      return true;
    return false;
  }
  if (!hasSignal && !tokens.includes("brand"))
    return false;
  if (unknownActorExplicitToken(first)
      || UNKNOWN_ACTOR_KNOWN.has(first)
      || DESCRIPTIVE_VERSION.test(first))
    return false;
  /* Unknown + media subject is a scene object
     (observatory-photo-uploaded-by-owner). */
  if ((EXPLICIT_UPLOAD_MEDIA_TOKENS as readonly string[])
      .includes(tokens[1] ?? ""))
    return false;
  return true;
}
/** Explicit upload/brand structured claim (loop35 B):
 *  "owner" for an upload compound, "brand" for a
 *  brand upload/asset compound, undefined otherwise
 *  (third-party/customer/client/staff upload, bare
 *  owner-photo/manual, unknown tail: stock). One
 *  predicate for source, provider, claimed field and
 *  JSON ref keys/objects; caption/attribution never
 *  call it. AI is checked by callers first. */
export function explicitUploadClass(
  value: string | undefined): "owner" | "brand" | undefined {
  if (typeof value !== "string" || !value.trim())
    return undefined;
  const canonical = collapsedMediaCanonical(value);
  if (!canonical) return undefined;
  /* Loop38 B: a third-party/other actor compound
     is stock, never owner/brand, even beside
     upload/replace/owner/brand words; an explicit
     owner/brand replace is owner/brand and an
     ai/provider replace is ai (never owner/brand
     here -- the AI predicate decides it). */
  if (thirdPartyActorValue(value)) return undefined;
  /* Loop39 B: unknown named/role actor in actor
     position is stock, never owner/brand, even
     beside an explicit owner/brand word
     (owner-replaced-by-<unknown>, <unknown>-
     uploaded-by-owner, concierge-uploaded-photo,
     <unknown>-brand-asset). */
  if (unknownActorStockValue(value)) return undefined;
  const replace = replaceClass(value);
  if (replace === "ai") return undefined;
  if (replace) return replace;
  if (BRAND_SOURCES.has(canonical)) return "brand";
  if (OWNER_SOURCES.has(canonical)) return "owner";
  const hasSignal = canonical.includes("upload");
  /* Brand first: brand-uploaded-photo is brand, not
     owner, though it carries the upload signal. A
     business/company/merchant head needs the signal
     (business-photo alone is stock); a brand head
     also counts with an asset/library/gallery/media
     tail and no signal (brand-asset-photo). */
  if (segmentsIntoVocab(
      canonical, EXPLICIT_UPLOAD_BRAND_VOCAB)) {
    if (canonical.includes("brand")
      && (hasSignal
        || EXPLICIT_BRAND_CONTEXT_TOKENS.some((token) =>
          canonical.includes(token))
        || EXPLICIT_UPLOAD_MEDIA_TOKENS.some((token) =>
          canonical.includes(token))))
      return "brand";
    if (hasSignal
      && EXPLICIT_UPLOAD_BRAND_TOKENS.some((token) =>
        token !== "brand" && canonical.includes(token)))
      return "brand";
  }
  if (hasSignal && segmentsIntoVocab(
      canonical, EXPLICIT_UPLOAD_OWNER_VOCAB))
    return "owner";
  /* Loop36 B descriptive compound: clinic-
     uploaded-photo, uploaded-treatment-room,
     owner-uploaded-interior, uploaded-by-owner-
     <descriptive>, brand-asset-interior. */
  return descriptiveUploadClass(value);
}
export function isExplicitUploadValue(
  value: string | undefined): boolean {
  return explicitUploadClass(value) === "owner";
}
export function isExplicitBrandValue(
  value: string | undefined): boolean {
  return explicitUploadClass(value) === "brand";
}
const STOCK_SOURCES = new Set(["stock", "licensedstock", "sample", "unsplash", "pexels"]);
const NONE_SOURCES = new Set(["none", "placeholder", "template", "composite"]);

/* Every structured provenance string on a record/ref,
   whichever key or JSON object shape carries it
   (loop34 B). Name/id/caption text is never read. */
export function structuredProvenanceValues(
  record: MediaRecordLike): string[] {
  const out: string[] = [];
  const push = (value: unknown) => {
    if (typeof value === "string" && value.trim())
      out.push(value);
    else if (value && typeof value === "object") {
      const object = value as Record<string, unknown>;
      for (const key of ["name", "type", "provider",
        "source", "mediaSource"]) push(object[key]);
    }
  };
  push(record.source);
  push(record.provider);
  push(record.mediaSource);
  push(record.sourceType);
  push(record.providerName);
  push(record.generatedBy);
  push(record.origin);
  return out;
}
function recordId(record: MediaRecordLike): string {
  const id = typeof record.id === "string" ? record.id
    : typeof record.libraryAssetId === "string"
      ? record.libraryAssetId : "";
  return id.trim().toLowerCase();
}
export function isTemplateArtworkRecord(record: MediaRecordLike): boolean {
  return recordId(record).startsWith("template-")
    || structuredProvenanceValues(record).some((value) =>
      canonicalSource(value) === "template"
      || canonicalSource(value) === "composite");
}
function hasAiShape(record: MediaRecordLike): boolean {
  const id = recordId(record);
  if (/(?:^|[-_])ai(?:[-_]|$)/.test(id)
    || /(?:^|[-_])genai(?:[-_]|$)/.test(id)
    || /(?:^|[-_])generated[-_]by[-_]ai(?:[-_]|$)/.test(id)
    || /^(?:carousel[-_])?generated[-_]/.test(id)) return true;
  if (isAiSourceValue(typeof record.provider === "string"
    ? record.provider : undefined)) return true;
  const name = normalizeLabelLine(
    typeof record.name === "string" ? record.name : "")
    .trim().toLowerCase()
    .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s"'“”‘’(\[{«-]+/u, "");
  if (/^(?:ai[- ]generated|generated by ai|ai image|ai[-_]|generated[- ]|genai\b|gen ai\b|generative ai\b)/.test(name)) return true;
  if (/\bai[- ]generated\b/.test(name) || /\bgenerated by ai\b/.test(name)
    || /\bgenai\b/.test(name) || /\bsynthetic\b/.test(name)
    || /\b(?:machine|computer|digitally|algorithmically)[- ]generated\b/.test(name)
    || /\bgenerated digitally\b/.test(name)
    || /\b(?:gpt[- ]?4o|gpt[- ]?image|gemini|sdxl|sd ?3(?:\.5)?(?: (?:large|medium|turbo))?|copilot|grok|claude|llama|mistral|deepseek|qwen|midjourney|dall[- ]?e|firefly|imagen|ideogram|nano banana|higgsfield|kandinsky|meta imagine|seedance|pixverse|vidu|cogvideox?|mochi|ltx|skyreels|ernie|aurora|night ?cafe|craiyon|artbreeder|deep ?ai|starry ?ai|tensor ?art|sea ?art|dream ?studio|google flow|google whisk|image ?fx|meta movie gen|movie gen|playground ai|lexica|blue ?willow|wombo|get ?img|imagine art|recraft|krea|magnific|replicate)\b/.test(name)
    || /\b(?:made|created|generated|rendered|crafted|produced) (?:with|by|using|via|through|on|in) (?:genai|openai|midjourney|dall[- ]?e|firefly|gpt|gemini|sdxl|copilot|grok|claude|llama|mistral|deepseek|qwen|imagen|flux|ideogram)\b/.test(name)
    || /\b(?:openai|midjourney|dall[- ]?e|firefly|gemini|sdxl|copilot|grok|claude|llama|mistral|deepseek|qwen|imagen|flux|ideogram)[- ](?:generated|created|made|rendered)\b/.test(name)
    // Structural unknown provider in a legacy file name:
    // generated/rendered/created with|by <unknown>, or
    // <unknown>-generated/rendered/created (hand/home-made
    // and user/owner-generated never match).
    || /\b(?:generated|rendered|created) (?:with|by|using|via|through|on|in) [a-z0-9]/.test(name)
    || /(?<!\b(?:hand|home|custom|tailor|self|user|owner|human))\b[a-z0-9]+[- ](?:generated|rendered|created)\b/.test(name)
    || /\b(?:digitally|computer|machine|algorithmically|synthetically)[- ](?:generated|created|made|rendered)\b/.test(name)
    || /\b(?:generated|created|rendered) digitally\b/.test(name)) return true;
  /* Generic provider file-name shape (QA 72fe152 B): a
     legacy name carrying a provider token (dreamina-…,
     adobe-express-…, canva-dream-lab.jpg) is ai whatever
     provider it is; caption-ambiguous/common-word tokens
     (did, imagine) never match by name alone. */
  const stem = name.replace(/\.[a-z0-9]+$/, "");
  const stemCanonical = stem.replace(/[^a-z0-9]+/g, "");
  if (/\bd[-·. ]id\b/.test(name)) return true;
  if ([...AI_PROVIDER_CANONICAL].some((provider) =>
    provider.length >= 5 && provider !== "imagine"
    && stemCanonical.includes(provider))) return true;
  if (stem.split(/[^a-z0-9]+/).some((token) =>
    AI_PROVIDER_CANONICAL.has(token) && token !== "did"
    && token !== "imagine" && token !== "wan")) return true;
  // Provider-like legacy name shape (QA 9270369 B):
  // zynth-ai-…, image-generator-…, diffusion-… file names.
  if (/(?:^|[-_ ])(?:generator|generative|diffusion|txt2img|img2img|synthetic[-_ ]photograph|prompt[-_ ]generated|text[-_ ]to[-_ ](image|video))/.test(stem)
    || stem.split(/[^a-z0-9]+/).some((token) =>
      token === "ai" || token === "genai"
      || (/^[a-z]{3,}ai$/.test(token) && token !== "dubai"))) return true;
  // Robot-emoji prefix is an AI marker even without words.
  if (/^\s*🤖/u.test(record.name ?? "")) return true;
  return false;
}

export function mediaSourceFromPersistedRecord(
  record: MediaRecordLike): MediaSource {
  const kind = (typeof record.kind === "string"
    ? record.kind : "image").trim().toLowerCase();
  if (kind === "document" || kind === "other") return "none";
  if (isTemplateArtworkRecord(record)) return "stock";
  /* Source/provider symmetry (loop34 B): every
     structured value is read with the same explicit
     AI predicate and the same upload/brand sets,
     whichever field/key/object shape carries it.
     AI beats a contradictory upload/brand/stock
     claim; explicit upload beats brand/stock;
     placeholder in any field is none; else stock. */
  const values = structuredProvenanceValues(record);
  if (values.some((value) => isExplicitAiValue(value)))
    return "ai";
  /* Upload/brand compounds (loop35 B): the same
     explicitUploadClass predicate in every field,
     media tail included; a customer/client/staff
     upload value classifies undefined here and the
     record falls through to stock. */
  const uploadClasses = values.map(explicitUploadClass);
  if (uploadClasses.includes("owner")) return "owner";
  if (uploadClasses.includes("brand")) return "brand";
  const canonical = values.map(canonicalSource);
  if (canonical.some((value) => value === "placeholder"))
    return "none";
  return "stock";
}
export function isAiMediaRecord(record: MediaRecordLike): boolean {
  return mediaSourceFromPersistedRecord(record) === "ai";
}
/** Filter bucket: AI/stock/none never count as "Your photos". */
export function isOwnerMediaSource(source: MediaSource | undefined): boolean {
  return source === "owner" || source === "brand";
}

/** Recompute provenance from refs. `claimed` describes only the
 *  photo embedded in a template composite ref (render outcome /
 *  parent version); actual refs always win over the claim, and
 *  an explicit claimed "none" (detached) wins over legacy
 *  caption derivation but not over genuine refs. */
/* Acquisition stock evidence (QA 5a107cc B): a
   Footage credit / Delivered by / Licensed from /
   Downloaded from / Stock source label line in the
   caption, JSON attribution or persisted attribution
   is stock over genuine owner/brand refs, exactly as
   an AI disclosure is ai over them. Relief tails
   derive nothing; zero refs stays none (caller). */
function hasUnknownProvenanceEvidence(
  caption: string, attribution?: string,
  jsonAttribution = ""): boolean {
  const lines = [
    ...(attribution ? attribution.split("\n") : []),
    ...jsonAttribution.split("\n"),
    ...splitLines(caption),
  ];
  return lines.some((line) => {
    const v = normalizeLabelLine(line).trim();
    if (!v || isExplicitAiValue(v)) return false;
    if (labelledReliefLine(v) || isLegitProviderValue(v))
      return false;
    return attributionIndicatesAi(v)
      || labelledProviderIndicatesAi(v)
      || acquisitionLabelClass(v)?.kind === "ai";
  });
}
function acquisitionStockTail(
  caption: string,
  attribution?: string,
  jsonAttribution = "",
): string | undefined | false {
  for (const value of [attribution, jsonAttribution]) {
    if (!value) continue;
    for (const line of value.split("\n")) {
      const acq = acquisitionLabelClass(line.trim());
      if (acq?.kind === "stock") {
        if (/^licensed stock(?:\s*[^\p{L}\p{N}\s]+\s*)+/iu
          .test(line.trim())) return line.trim();
        return acq.tail ?? false;
      }
    }
  }
  if (caption) {
    for (const line of splitLines(caption)) {
      if (AI_NEGATION.test(normalizeLabelLine(line))) continue;
      const acq = acquisitionLabelClass(
        normalizeLabelLine(line).trim());
      if (acq?.kind === "stock") {
        const normalized = normalizeLabelLine(line).trim();
        if (/^licensed stock(?:\s*[^\p{L}\p{N}\s]+\s*)+/iu
          .test(normalized)) return normalized;
        return acq.tail ?? false;
      }
    }
  }
  return undefined;
}
export function mediaSourceFromRefs(
  refs: readonly MediaRecordLike[],
  claimedInput?: MediaSource | string,
  mediaAttribution?: string,
  _caption = "",
): MediaSourceInfo {
  if (!refs.length) return { mediaSource: "none" };
  const claimed = normalizeMediaSource(claimedInput);
  const classes = refs.map((ref) =>
    mediaSourceFromPersistedRecord(ref));
  if (classes.includes("ai") || claimed === "ai")
    return { mediaSource: "ai" };
  if (classes.includes("stock")) {
    void mediaAttribution;
    return { mediaSource: "stock",
      mediaAttribution: STOCK_ATTRIBUTION };
  }
  if (classes.includes("brand"))
    return { mediaSource: "brand" };
  if (classes.includes("owner"))
    return { mediaSource: "owner" };
  return { mediaSource: "none" };
}
/** Resolve provenance. With `refs` (every server/content path)
 *  authority is recomputed from the refs; the structured field
 *  is only the composite claim. Without refs (legacy callers
 *  that cannot know the ref state) the structured field wins
 *  and caption derivation is stock/AI only; `hasMedia: false`
 *  is explicit zero-media => "none". Caption text never yields
 *  owner/brand. */
export function resolveMediaSource(input: {
  mediaSource?: unknown;
  mediaAttribution?: unknown;
  content?: string;
  caption?: string;
  hasMedia?: boolean;
  refs?: readonly MediaRecordLike[];
}): MediaSourceInfo {
  /* Caption/content/JSON text never read for
     provenance (loop29). Refs are the authority;
     without refs the structured field is. */
  if (input.refs !== undefined) {
    return mediaSourceFromRefs(
      input.refs,
      typeof input.mediaSource === "string"
        ? input.mediaSource : undefined,
      typeof input.mediaAttribution === "string"
        ? input.mediaAttribution : undefined,
    );
  }
  if (input.hasMedia === false)
    return { mediaSource: "none" };
  const structured = normalizeMediaSource(input.mediaSource);
  if (structured) {
    return structured === "stock"
      ? { mediaSource: "stock",
          mediaAttribution: STOCK_ATTRIBUTION }
      : { mediaSource: structured };
  }
  if (input.hasMedia === true)
    return { mediaSource: "stock",
      mediaAttribution: STOCK_ATTRIBUTION };
  return {};
}
/** Setup-preview attribution string -> source. Attribution
 *  text alone is not an upload/generate ref: any claim/
 *  credit head is stock with attribution exactly
 *  "Licensed stock" (loop31 B); only an exact explicit-
 *  generate token ("ai"/"generated"/provider) is ai.
 *  An upload compound in attribution text is NOT an
 *  owner claim here (loop35 B): attribution never
 *  yields owner/brand. */
export function mediaSourceFromAttribution(
  attribution: string | undefined): MediaSourceInfo {
  if (!attribution?.trim()) return {};
  if (isExplicitAiValue(attribution))
    return { mediaSource: "ai" };
  return { mediaSource: "stock",
    mediaAttribution: STOCK_ATTRIBUTION };
}
/** One label wording for every surface incl. burned-in artwork. */
export function mediaSourceLabel(info: MediaSourceInfo): string | undefined {
  if (info.mediaSource === "owner" || info.mediaSource === "brand") return "Your photo";
  if (info.mediaSource === "ai") return "AI image";
  if (info.mediaSource === "stock")
    return `Sample imagery · ${STOCK_ATTRIBUTION}`;
  return undefined;
}
