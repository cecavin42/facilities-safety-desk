// safety-502: what the question log keeps instead of the words of a question
// the assistant turned away as personal (pay, benefits, medical, or a decision
// about one person). The ask route writes it; the local check scripts look
// for it. Written by Claude (limits-under-load, night of Nov 30, 2026).
export const PERSONAL_QUESTION_LOGGED = "[personal question, text not kept]";
