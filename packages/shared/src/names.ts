// Names as the agent and reminders use them. specs/06-tenant-context.md, specs/08-multilingual.md

/** What the AI assistant calls itself on calls and in messages. */
export const ASSISTANT_NAME = "Shanaya";

/** One word of a name (or all of it), letters and their accent marks only (any script), at most 40 characters; null if nothing is left. */
export function cleanName(name: string | null | undefined, word: "first" | "last" | "full"): string | null {
  const words = (name ?? "").split(/\s+/).map((w) => w.replace(/[^\p{L}\p{M}]/gu, "")).filter(Boolean);
  const picked = (word === "full" ? words.join(" ") : word === "first" ? words[0] : words.at(-1))?.slice(0, 40).trim();
  return picked || null;
}

// Devanagari spellings of common names, so the model doesn't misspell them (and the Hindi voice doesn't
// mispronounce them). shortcut: a small fixed list; unknown names stay in Roman letters, which the voice can read.
const HINDI_NAMES: Record<string, string> = {
  aarav: "आरव", aditi: "अदिति", ajay: "अजय", akanksha: "आकांक्षा", amit: "अमित", anil: "अनिल", anita: "अनीता", anjali: "अंजलि", arjun: "अर्जुन",
  deepak: "दीपक", farah: "फ़राह", gaurav: "गौरव", imran: "इमरान", kavya: "काव्या", karan: "करण", kiran: "किरण", lakshmi: "लक्ष्मी",
  manoj: "मनोज", maya: "माया", meera: "मीरा", mohan: "मोहन", neha: "नेहा", pooja: "पूजा", priya: "प्रिया", rahul: "राहुल", rajesh: "राजेश",
  ravi: "रवि", ritu: "रितु", rohit: "रोहित", sanjay: "संजय", shanaya: "शनाया", shivam: "शिवम", sneha: "स्नेहा", sunil: "सुनील", suresh: "सुरेश",
  vikram: "विक्रम", vijay: "विजय", agarwal: "अग्रवाल", gupta: "गुप्ता", goel: "गोयल", joshi: "जोशी", kumar: "कुमार", mishra: "मिश्रा",
  palak: "पलक", patel: "पटेल", sharma: "शर्मा", singh: "सिंह", verma: "वर्मा", yadav: "यादव",
};

/** The name in Devanagari, word by word, if we know it (or it already is), otherwise as given. */
export function hindiName(name: string): string {
  return name.split(" ").map((w) => HINDI_NAMES[w.toLowerCase()] ?? w).join(" ");
}
