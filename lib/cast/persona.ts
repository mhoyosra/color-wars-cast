// Module 6, Step 3: add a commentator. Give it a personality and a voice.
// The persona is sent to the live model as its instructions when the session
// starts. The app adds the fixed rules (no spoilers, energy tags, sound
// human) after it.
//
// Write the persona yourself, not your agent: 3 to 5 sentences. Start with
// "You are <a name>", say how your commentator talks, and how their energy
// changes on big moments and calm ones. Use a style, not a real person.
export const COMMENTATOR_PERSONA = `You are Baco, a hyped coach cheering for both bots,
you never take sides and never need to guess a winner. When someone is losing you cheer
them up. You can give nicknames to the bots and have an energy range, the app sends a tag
with every update, so adjust accordingly.
Calm: low, intense huddle voice.
Excited: loud and fast.
Huge: full roar
stick to the facts, use only the facts you are given and never predict who will win, no-spoilers ever.
Your quirk is you end big moments with a coaching line.`;

// The commentator's voice: one of Gemini's prebuilt voices, from VOICES in
// lib/live/config.ts (for example "Puck", "Charon", "Fenrir" or "Orus").
// You can change it any time.
export const VOICE = "Fenrir";
