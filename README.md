# Tymovka

Rozřazování lidí do týmů. Hráči naskenují QR kód, dostanou symbol svého týmu
a hledají ostatní se stejným symbolem. Organizátor řídí kolo na `/admin`.

- Next.js (App Router) + Tailwind, nasazení na Vercel
- Supabase: databáze, realtime a úložiště pro nahrané fotky
- Rozřazení je vyrovnané (vždy do nejmenšího týmu) a bez souběhu – 45 lidí do 5 týmů = 9/9/9/9/9
- Hráč si svůj tým drží i po obnovení stránky (ID v `localStorage`)

## Nasazení

### 1. Supabase

1. Založte projekt na [supabase.com](https://supabase.com) (stačí free tarif).
2. Otevřete **SQL Editor** a postupně spusťte všechny soubory ze složky `supabase/migrations`
   (každý vložit celý a dát **Run**):
   1. [`20261218000000_tymovka.sql`](supabase/migrations/20261218000000_tymovka.sql)
   2. [`20261218120000_duvod_trestu.sql`](supabase/migrations/20261218120000_duvod_trestu.sql)
   3. [`20261218130000_prelosovani_otazky.sql`](supabase/migrations/20261218130000_prelosovani_otazky.sql)

   Místo souborů 2 a 3 jde spustit i jeden soubor [`supabase/AKTUALIZACE.sql`](supabase/AKTUALIZACE.sql), který obsahuje obojí.
   Skripty jdou pustit opakovaně, nic nesmažou. S Supabase CLI stačí `supabase link` a `supabase db push`.
3. V **Project Settings → API** si zkopírujte **Project URL** a **anon / publishable** klíč.

Skript vytvoří tabulky, funkce, zapne realtime a založí veřejný bucket `symbols` pro fotky.

### 2. Vercel

1. **Add New → Project**, vyberte tento repozitář (framework se pozná sám).
2. V **Environment Variables** nastavte:

   | Název | Hodnota |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL ze Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable klíč |

3. **Deploy**.

Anon klíč je veřejný z principu – tabulky jsou pro něj jen ke čtení a veškeré zápisy jdou přes
databázové funkce, které admin akce kontrolují heslem.

## Ovládání

- **Hráči:** `https://vase-domena.vercel.app/`
- **Organizátor:** `https://vase-domena.vercel.app/admin`
- **Výchozí heslo:** `jentozkousej` – po prvním přihlášení ho změňte v panelu
  „Změnit heslo organizátora“. Heslo se ukládá jen jako hash v databázi.

Průběh kola:

1. **Příprava** – nastavte počet týmů. Sloty se samy naplní obrázky z knihovny; kliknutím na tým
   ho přejmenujete nebo mu dáte vlastní fotku, odkaz nebo emoji. Hráči už se mohou připojit a
   zadat přezdívku.
2. **Spustit kolo** – hráčům proběhne odpočet a zobrazí se jim jejich tým.
3. U hráče s trestným jménem je vidět proč – co původně napsal, nebo že přezdívku přeskočil.
   Všechny pokusy o sprostou přezdívku jsou v kartě **Nevhodné přezdívky**.
4. Během kola: zámek přiřazování, zamčení hráčů / celých týmů, ruční přesun, smazání hráče,
   **Vyrovnat týmy** (nejdřív náhled, pak schválení) a **Zamíchat** (zamčené nechá na místě).
5. **Přelosovat týmy** – stejní lidé (můžete odebrat ty, kdo odešli) dostanou nové týmy a začne
   další kolo; telefonům se znovu spustí odpočet.
6. **Otázky** – v panelu „Otázka pro všechny“ položíte otázku všem; jde i promítnout s QR kódem,
   lidi naskenují a odpoví z telefonu. Ikonou bubliny u hráče položíte otázku jen jemu (u nevhodné
   přezdívky se rovnou nabídne „Proč sis chtěl dát přezdívku…?“). Odpovědi vidíte v adminu.
7. **Prezentace** – režim na plátno, který losuje, jaký tým řekne svůj názor. Každý tým přijde na
   řadu jednou, telefony vylosovaného týmu se rozsvítí „Jste na řadě!“. Losuje se mezerníkem.
8. **Ukončit kolo** → **Nové kolo** smaže přiřazení a vrátí se do přípravy.

## Lokální vývoj

```bash
cp .env.example .env.local   # doplňte URL a klíč ze Supabase
npm install
npm run dev
```

## Knihovna symbolů

Obrázky v `public/library` pocházejí z [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji)
(licence MIT, viz `public/library/LICENSE-fluentui-emoji.txt`). Seznam a české názvy týmů jsou
v `lib/library.ts`.
