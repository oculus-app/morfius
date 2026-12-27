/**
 * What using Voyage means, worded once for onboarding's Library step and
 * Settings → Search index (docs/retrieval.md). Embedding refuses until the
 * student has ticked that they opted out (`EmbedError::OptOutUnconfirmed`).
 */
export const VOYAGE_TRAINING_DISCLOSURE =
  "With a Voyage key, Morfius sends Voyage pictures of your PDFs' pages and your search questions. Voyage's terms give it a worldwide, perpetual, irrevocable licence to what you send, including to train its models, unless you opt out in your Voyage account. Opting out needs a payment method on file there.";

/** The disclosure in one line, where the whole of it is folded beneath. */
export const VOYAGE_TRAINING_LINE =
  "Sends your page images and search questions to Voyage, which may train on them unless you opt out.";

export const VOYAGE_OPT_OUT_LABEL =
  "I have opted out of Voyage using my data for training, in my Voyage account.";

/** Shown while the tick is missing. */
export const VOYAGE_OPT_OUT_REQUIRED =
  "Nothing is sent to Voyage until you confirm this.";
