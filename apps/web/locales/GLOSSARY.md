# Dutch glossary

How DropTracker reads in Dutch. Keep this consistent across every area file;
when Dutch-speaking players say a term reads wrong, change it here first and
then everywhere it is used.

## Voice

- Informal **je/jij/jouw**, never *u*. That's how gaming sites talk.
- Short and plain. Translate the meaning, not word for word. A Dutch button
  label can be shorter than the English one.
- Sentence case for headings and buttons, as in the English ("Groepsinstellingen", not "Groeps Instellingen").
- Dutch writes compounds as one word: *groepsinstellingen*, *ranglijst*,
  *eventteam*. With an English word or an abbreviation, use a hyphen: *KC-mijlpaal*, *PB-tijd*, *clog-slot*.

## Never translated (in-game names and game slang)

OSRS has no Dutch client, so Dutch players use the English game vocabulary.
Leave these exactly as they are:

- Item, NPC, boss, raid, minigame, quest, skill, diary and Combat Achievement
  names. Never wrap them in `t()`. They arrive as data anyway.
- **drop / drops, loot, KC, PB, CA, clog, GP, gp, EHP, EHB, RSN, pet, raid,
  slayer, untradeable**, *Collection Log*, *Combat Achievements*, *Achievement
  Diary*, *Hiscores*
- Product and brand names: DropTracker, Wise Old Man (WOM), RuneLite, Discord,
  Jagex, Old School RuneScape (OSRS), Stripe, PayPal, the DropTracker plugin
- Feature names that are brands of their own: **Lootboard**, **Hall of Fame**,
  **Premium**, **Supporter**, **Loot Sweep**, **Bingo**, **Activity** (the Discord app)
- Discord terms that Discord itself leaves in English: *webhook*, *embed*, *slash command*

## Preferred translations

| English | Dutch |
|---|---|
| group / clan | groep / clan (use "clan" when the English says clan) |
| member(s) | lid / leden |
| player | speler |
| leaderboard(s) | ranglijst(en) |
| event | event (mv. events) |
| team | team |
| task | taak |
| tile (bingo) | vakje |
| board | bord |
| points | punten |
| submission | inzending |
| submit | insturen (button: "Insturen") |
| manual submission | handmatige inzending |
| proof | bewijs |
| screenshot | screenshot |
| review (queue) | beoordeling / beoordelen |
| approve / reject | goedkeuren / afwijzen |
| pending | in behandeling |
| settings | instellingen |
| notification | melding |
| channel | kanaal |
| server (Discord) | server |
| sign in / sign out | inloggen / uitloggen |
| dashboard | dashboard |
| admin | beheerder (the admin panel: "beheer") |
| staff | staff |
| owner | eigenaar |
| personal best | persoonlijk record (abbreviation stays PB) |
| collection log | collection log (short: clog) |
| suggestion | suggestie |
| ticket (support) | ticket |
| docs | documentatie |
| news | nieuws |
| search | zoeken |
| save / cancel / delete / edit | opslaan / annuleren / verwijderen / bewerken |
| loading… | laden… |
| total | totaal |
| value | waarde |
| this month / week / day | deze maand / week / dag |
| all time | aller tijden |
| subscription | abonnement |
| tier | tier |

## Numbers and dates

- Leave number formatting as it is (`1,234,567`, `1.2M`). That's how the game
  shows amounts, and the GP shorthand is shared slang.
- Dates and month names can follow Dutch formatting:
  `toLocaleDateString(intlLocale(t.locale), …)`.
