# GTScout

Ett digitalt märkesbibliotek för Gullbrandstorps Scoutkår.

Projektet innehåller:

- Scoutmärken
- Sökning
- Filtrering
- Progression
- Ledarstöd
- Ledardokument
- Aktivitetsbibliotek
- Lägerbål med sånger
- Terminsplanering
- Kårens årshjul

Utvecklas med HTML, CSS och JavaScript.

## Terminsplanering

Välj **Ny planering** för att skapa en tom planering eller utgå från kårens standardplanering. En administratör väljer standardplanering för kåren under **Administration → Kårer**. Om ingen valts, eller i lokalt läge utan kår, används den första tillgängliga. Kör den uppdaterade [db/schema.sql](db/schema.sql) i varje Supabase-miljö för att aktivera inställningen. Välj målgrupp och en malltermin, ett läsår eller alla mallens terminer. Förhandsvisningen visar namn, märken och aktiviteter före sparning. Vid flera terminer är valt år och termin den tidigaste starten; mallens läsår fördelas därefter kronologiskt över kalenderåren. Mallens anteckning kopieras och en egen anteckning läggs till.

## Navigering

På Hem väljer du under **Visa → Anpassa Hem** vilka sidor som visas på Hem och i flikarna och vilken ordning de har. Bortvalda sidor som du har behörighet till finns fortfarande i hamburgermenyn under **Navigering**, som alltid är utfälld. Att besöka en sådan sida ändrar inte valet. Inställningen sparas i webbläsaren.

## Märken

Märkesbiblioteket visar hela katalogen med sökning och filter. Under **Visa** finns **Målgruppsvy** för att gruppera märkena. Standardplaneringarnas märken visas i **Funktioner → Utvecklingstrappa**, inte som ett separat val i märkesbiblioteket.

Egna märken kan få någon av Scouternas märkestyper, exempelvis tillhörighetsmärke. Befintliga märken behåller sin typ. När ett eget märke skapas kan kårens rekommenderade placering anges; den kan också ändras senare i märkesbeskrivningen.

**Märkesplacering** visar Scouternas rekommenderade bild och en länk till deras guide. Inloggade med kår ser i stället kårens egen bild och text om sådana finns. Administratören kan ändra bilden och texten med **Redigera** i dialogen. Kör om [db/schema.sql](db/schema.sql) i varje Supabase-miljö för att aktivera textfältet.

I utvecklingstrappans **Översikt** finns **Skriv ut A3**. Utskriften visar hela den valda standardplaneringens översikt med alla målgrupper, år och terminer på en stående A3-sida. Välj A3, stående format och stäng av webbläsarens sidhuvud och sidfot i utskriftsdialogen om inställningarna inte följer med automatiskt. Utskriften kan även sparas som PDF.

I utskriften visas åren i fallande ordning, med sista året överst (år 3, år 2, år 1). VT visas före HT inom varje år. Översikten på skärmen behåller stigande årsordning med HT före VT.

## Inloggning och synkning

Inloggningen gäller hela applikationen på samma webbplats och återställs när du byter sida. Varje vy hämtar sin data från Supabase med användarens kår och behörigheter. Utan inloggning finns det lokala läget kvar.

I administrationen visas användare som väntar på kårtilldelning överst. Övriga användare grupperas efter roll i grupper som är ihopfällda från början; systemadministratörer utan kår visas bland administratörerna.

Overifierade e-postadresser markeras i användarlistan. Efter en varning kan administratören bekräfta adressen utan verifieringsmejl; detta bevisar inte att användaren äger adressen. Kåradministratörer kan bekräfta konton i den egna kåren och otilldelade konton som ansökt till den. Andra otilldelade konton måste först tilldelas kåren; systemadministratörer kan bekräfta alla konton. Kör den uppdaterade [db/schema.sql](db/schema.sql) och distribuera Supabase Edge Function `confirm-user-email` i varje miljö, exempelvis med `supabase functions deploy confirm-user-email --project-ref PROJEKTREF`. Funktionen använder Supabases servermiljös `SUPABASE_SERVICE_ROLE_KEY`; den nyckeln får aldrig läggas i klienten. En bekräftelse loggas i funktionens serverlogg med administratörens och användarens ID.

Märkesanteckningar som skrivs som oinloggad gäst sparas i webbläsaren och finns kvar när du byter modul eller laddar om sidan. Att en sida startar utan inloggad session rensar inte lokala data.

Märkningen **Lokal** visas bara för en befintlig anteckning som ännu inte sparats i databasen. Märkeskort och öppna märkesdialoger uppdateras direkt när en anteckning sparas, tas bort, synkas eller raderas vid utloggning. Ändringar från en annan flik uppdaterar också märkningen.

Vid utloggning rensas lokal kårdata för planeringar, arrangemang, årshjul, scouter, märkesanteckningar och aktivitetskopplingar. Vyinställningar och den publika receptcachen behålls. Pågående hämtningar får inte återställa kårdata efter utloggning.

Om osynkade lokala uppgifter riskerar att raderas visas en varning med berörda typer och antal eller väntande ändringar innan utloggningen genomförs. Välj **Avbryt** för att behålla både inloggningen och alla lokala uppgifter, eller bekräfta för att logga ut och radera dem. Varningen gäller även poster som tidigare behållits lokalt och sparningar som ännu inte bekräftats av databasen. För äldre märkesanteckningar utan känd synkstatus visas en försiktighetsvarning. Lokala recept och osynkade årshjul som finns kvar efter utloggning räknas inte som dataförlust. Automatisk utloggning, till exempel från en annan flik, kan inte avbrytas med denna varning.

Aktivitetskopplingar cachas även när du arbetar inloggad. En tom cache ger ingen varning; befintliga kopplingar jämförs med databasen så att redan sparade kopplingar inte räknas som lokala. Om kontrollen misslyckas visas en försiktighetsvarning.

När lokala recept, märkesanteckningar, arrangemang, planeringar, aktiviteter eller årshjul behöver hanteras visas en gemensam dialog. Den listar exakt de berörda posterna och vilken kår de sparas till. Långa anteckningar kan visas i sin helhet; vid konflikt visas både den lokala texten och kårens text samt en varning om att sparning ersätter kårens anteckning. Årshjul visar namn och antal ringar och händelser eftersom årvalet hör till vyn, inte det sparade hjulet.

**Behåll lokalt**, krysset, Escape och klick utanför dialogen behåller de listade posterna utan uppladdning. **Ta bort lokala poster** kräver en extra bekräftelse och påverkar inte kårens databasposter. **Spara i kårens databas** laddar upp de listade posterna. Befintliga, redan databasanslutna arrangemang och årshjul fortsätter synka sina väntande ändringar som tidigare. Dialoger visas en åt gången och avbryts om användaren loggar ut, byter kår eller förlorar skrivbehörighet.

Valet att behålla lokalt gäller för oförändrade poster under samma inloggning i samma flik, även när du byter modul eller laddar om sidan. Ändrade eller tillkommande poster ger en ny fråga. Valen hålls isär per databas, användare, kår och typ av innehåll och rensas vid utloggning. Endast kontrollsummor sparas i flikens sessionslagring, inte innehållet i posterna. Upprepade besked om samma inloggning startar inte om aktivitetssynkningen.

Kör regressionstesterna med Node.js: `node --test tests/auth-sync.test.js`. Testerna använder en simulerad Supabase-klient och kräver inget konto eller databaskonfiguration.

Dialogerna och deras val testas med `node --test tests/local-changes-dialog.test.js tests/auth-sync.test.js tests/arshjul-sync.test.js tests/kokbok-sync.test.js`.

## Ledardokument

**Ledardokument** är en kårspecifik bokhylla med länkar till brev, dokument och bilagor. Inloggade gäster med tilldelad kår samt ledare och administratörer i den egna kåren kan läsa länkarna. Endast administratörer får lägga till, redigera och sortera dokument. De kan också ladda upp omslagsbilder (JPEG, PNG eller WebP, högst 5 MB), som lagras i en privat Supabase Storage-bucket och visas med tidsbegränsade länkar. Själva dokumenten ligger kvar i Teams, så Teams-behörigheten måste också begränsas till rätt personer.

Administratören anger namn och typ och väljer en befintlig kategori eller skriver en ny för varje dokument. Kategorierna på dokumentsidan kan fällas ihop. Med **Sortera** kan administratören flytta kategorier, dokument och bilagor med pilarna; ordningen sparas för hela kåren. En systemadministratör utan egen kår väljer först vilken kår som ska hanteras.

En bilaga kopplas till ett dokument i samma kår och visas i en ihopfälld bilagelista under dokumentet, i dokumentets kategori. Bilagornas namn syns även när listan är ihopfälld. Bilagorna kan sorteras var för sig under dokumentet. Befintliga bilagor utan koppling visas under **Bilagor utan dokument** och kan kopplas genom redigering. Om ett dokument tas bort behålls dess bilagor utan koppling.

Kör eller kör om [db/leader-documents.sql](db/leader-documents.sql) efter [db/schema.sql](db/schema.sql) i varje Supabase-miljö. Skriptet uppdaterar äldre dokumenttyper och deras sparade sortering, skapar den privata lagringsbucketen och sätter åtkomstregler för länkar och omslagsbilder. Row Level Security skyddar dem per kår; sidans meny och inloggningskontroll är inte den enda åtkomstspärren.

## Kårens säkerhetskopia

En inloggad administratör med kårtillhörighet kan under **Administration → Kårens säkerhetskopia** exportera kårens databasuppgifter och uppladdade märkesbilder till en JSON-fil. Backupen innehåller bland annat scouter och privata planeringar: filen är inte krypterad och ska förvaras säkert. Kontrollera att nedladdningen verkligen har slutförts. Saknas en märkesbild avbryts exporten.

Förbered varje databas genom att köra [db/schema.sql](db/schema.sql), [db/leader-documents.sql](db/leader-documents.sql), [db/arrangemang.sql](db/arrangemang.sql), [db/materialmallar.sql](db/materialmallar.sql), [db/slap.sql](db/slap.sql), [db/arshjul.sql](db/arshjul.sql), [db/kokbok.sql](db/kokbok.sql) och [db/lagerbal-planering.sql](db/lagerbal-planering.sql), följt av [db/kar-backup.sql](db/kar-backup.sql). Det sista skriptet skapar funktioner för kårbackup och en tabell med återställningskvitton. Det måste köras både i käll- och måldatabasen.

För återställning skapar en systemadministratör först en kår och ett administratörskonto i den nya miljön. Logga in som den kåradministratören, välj backupfilen och granska sammanställningen. Målkåren måste vara tom. Kårens befintliga namn, ort och koordinater behålls; uppgifterna i backupen visas som källa men ersätter dem inte. Den importerande administratören blir ägare till planeringarna; tidigare skapare och registrerare återställs inte. Delningstoken tas bort, så nya delningslänkar måste skapas.

Användarkonton, webbläsarnas osynkade uppgifter, egna lokala rollmallar och andra kårers data ingår inte. Kårens kopplingar kan vara beroende av andra kårers aktiviteter, recept eller egna märken. Sådana beroenden ingår inte i filen och måste finnas i måldatabasen innan importen kan genomföras. Synkronisera lokal data före export och gör återställningen innan andra börjar arbeta i den nya miljön. En arkiverad scout kan gallras enligt den ordinarie gallringsregeln även efter återställning.

Databasrader återställs i en transaktion. Bilder laddas upp separat och kan finnas kvar om en import avbryts; samma fil kan användas för ett nytt försök om målkåren fortfarande är tom. Om resultatet efter ett nätverksfel inte kan bekräftas, kontrollera först om uppgifterna redan finns. Backupen är begränsad till 50 MB och omfattar inte hela Supabase-projektet eller applikationens statiska kataloger.

Kör klienttesterna med `node --test tests/kar-backup.test.js`. Databastestet `node --test tests/kar-backup-sql.test.js` använder det valfria paketet `@electric-sql/pglite` och hoppas över om det inte är installerat. Testa även en faktisk återställning i en separat Supabase-miljö innan backupfunktionen används för skarp återhämtning.

### Importera utvalda kopior

Kör även den uppdaterade [db/kar-backup-copy.sql](db/kar-backup-copy.sql) i måldatabasen efter de övriga databasskripten, även om en tidigare version redan körts. Den inloggade kåradministratören kan sedan öppna **backupvisaren** från administrationen i en separat flik, välja en backupfil, söka i innehållet och välja enskilda aktiviteter, recept, lägerbålslistor, egna märken, årshjul, arrangemang, planeringar, märkesanteckningar och märkes- och aktivitetskopplingar. Övriga uppgifter visas endast för granskning.

Märkesanteckningar matchas automatiskt mot standardmärken med samma ID och mot nya kopior av valda aktiva egna märken. För övriga egna och okända märken väljs ett befintligt aktivt målmärke manuellt; namnförslag måste bekräftas. Jämförelsen visar befintlig text bredvid backupens text. Endast anteckningar som saknas i databasen skapas; samma eller annorlunda befintlig text ändras aldrig av importen. Om en anteckning skapas efter jämförelsen hoppas den över och resultatet visar antalet importerade och överhoppade. Kopian märks med kår och backupdatum. Osynkade lokala ändringar syns inte i jämförelsen: precis som vid vanliga ändringar kan en senare sparning från en gammal flik skriva över en importerad anteckning. Samordna därför importen med andra användare och kontrollera osynkade ändringar innan flikar uppdateras.

Serverns lista över standardmärken i `db/kar-backup-copy.sql` måste uppdateras när ID:n i `data/marken.json` ändras. Databastestet kontrollerar att listorna överensstämmer.

Visaren jämför aktiviteter, recept, lägerbålslistor, årshjul och arrangemang med en ögonblicksbild av kårens sparade databasposter. Matchning sker först på ID och därefter på namn, inklusive namn märkta med ”(från backup)”; en namnmatch är bara ett förslag och flera möjliga matchningar visas som osäkra. Skillnader kan öppnas sida vid sida. ID, kår, användare och tidsstämplar jämförs inte; receptens separata kategorier ingår, och aktiviteternas målgrupper jämförs utan hänsyn till ordning. Årshjulens ringar, händelser och synkinställningar jämförs som de lagrats, inklusive deras interna ID:n. Övriga innehållsfält jämförs som de lagrats. **Ingen match hittad** betyder inte säkert att posten saknas. Om hämtningen misslyckas visas ett fel i stället för att posterna markeras som saknade. Välj **Uppdatera jämförelsen** för en ny ögonblicksbild; osynkade lokala uppgifter ingår inte. Jämförelsen använder den befintliga adminbegränsade backuphämtningen och ändrar inga poster.

Aktiviteter, recept, lägerbålslistor, årshjul, arrangemang och planeringar skapas med nya ID:n, den importerande administratören som skapare och nya skapande- och ändringstidpunkter i den egna kåren, utan att befintliga poster skrivs över. Receptkategorier följer med sina recept. Märkes- och aktivitetskopplingar, arrangemang och planeringar måste väljas separat för att följa med. Visaren visar berörda kopplingar som varningar. Sångbiblioteket ingår inte i backupen, men lägerbålslistornas titlar, egna inslag och sångreferenser kopieras. Saknade sånger, eller att biblioteket inte kunde kontrolleras, visas som varningar.

Nya kopiors namn märks med ”(från backup)”, utan att märket upprepas om det redan finns. Visaren visar det nya namnet före import och markerar om ett långt namn måste förkortas för att rymmas i redigeringsvyn. Detta gäller selektiv kopieimport, inte full återställning.

Egna märken får nya ID:n, målkåren som ägare och målkårens namn som program. Uppladdade bilder följer med till målkårens bildlagring; standardbilden behålls. Inaktiva märken kopieras som inaktiva och kan inte användas som mål för anteckningar, planeringar eller aktivitetskopplingar. Scouternas märkesstatus följer inte med. Ett namn som redan används av ett aktivt eller inaktivt märke, eller av en annan vald kopia, stoppar importen; ändra namnet i målkåren eller välj bort den aktuella kopian. Namnkonflikter kontrolleras även i databasen. Bilder laddas upp före databastransaktionen och kan finnas kvar om importen misslyckas eller avbryts. Behåll fliken öppen för att försöka igen med samma import och bildsökvägar.

Årshjul importeras som fristående kopior med alla sparade ringar och händelser, inklusive återkommande serier, undantag och sparade att göra-listor med avprickningar. Ringarnas och händelsernas interna ID:n behålls inom kopian så att interna samband bevaras. Automatisk synkning och kopplingar till arrangemang, planeringar, möten och andra årshjul tas bort; sparade synkade händelser behålls som redigerbara fristående händelser. Bara det som faktiskt finns sparat i hjulet följer med. Berörda kopplingar visas före och efter importen. Okända eller ogiltiga format som riskerar att tappa innehåll avvisas med ett fel. Delningslänkar kopieras inte. Kårens standardårshjul ändras inte, men om inget standardhjul valts kan den alfabetiska förstaplatsen ändras. Öppna eller ladda om årshjulssidan för att hämta kopiorna.

Arrangemang kopieras med ursprungliga datum, status, deltagarantal, schema, anteckningar, erfarenheter och avprickningar. Interna ID:n för bland annat programpunkter och uppgifter förnyas, och delningslänkar tas bort. Kopplingar till valda aktiviteter och recept riktas till deras nya kopior. Andra kopplingar behålls endast om själva aktiviteten eller receptet med samma ID i den egna kåren överensstämmer; databasen kontrollerar detta igen vid import. Olösta kopplingar tas bort och deras ursprungliga ID:n och eventuella receptnamn sparas i arrangemangets anteckningar, med varning före och efter importen. Externa poster från andra kårer ingår inte nödvändigtvis i backupen och kan därför bli olösta även om de finns i måldatabasen. Sångernas sparade titlar följer med, men sångbiblioteket ingår inte. Årshjul med arrangemangssynkning kan få nya händelser för de importerade arrangemangen. Okända eller ogiltiga format som riskerar att tappa innehåll avvisas med ett fel.

Planeringar kopieras med möten, anteckningar, arkivstatus och synlighet. Administratören som importerar blir ägare även till privata kopior; planerings- och mötes-ID:n förnyas och gamla delningslänkar tas bort. Valda aktiviteter, aktiva egna märken och arrangemang kopplas till sina nya kopior. Aktiviteter och arrangemang med samma ID används annars bara när innehållet har verifierats. Standardmärken matchas på ID; egna målmärken och även andra målaktiviteter kan väljas manuellt. Olösta kopplingar tas bort och deras ID:n, sparade arrangemangsuppgifter och berörda ansvariga sparas i planeringens anteckningar och visas som varningar. Databasen kontrollerar målen igen; om ett mål har ändrats avbryts importen så att jämförelsen kan uppdateras. Okända mötesformat som kan medföra dataförlust avvisas. Lokala avprickningar finns inte i backupen. Möten i kopiorna kan skapa ytterligare händelser i årshjul med mötessynkning.

**Känd synkbugg:** stäng eller ladda om gamla planeringsflikar före importen. När en äldre flik sparar kan den annars radera planeringar som skapats efter att fliken öppnades ([#116](https://github.com/pstridh77/GTScout/issues/116)). Detta är en befintlig risk även utan backupimport.

Märkes- och aktivitetskopplingar väljs separat. Standardmärken matchas på ID och valda aktiva egna märken kopplas till sina nya kopior; annars krävs val av ett aktivt målmärke i kåren. En vald aktivitet kopplas som standard till sin nya kopia. Annars används samma ID automatiskt bara om aktivitetens innehåll överensstämmer med kårens sparade post. Det går också att välja en befintlig aktivitet manuellt, även från en annan kår; kontrollera att den är rätt eftersom andra kårers aktivitetsinnehåll inte nödvändigtvis ingår i backupen. Kopplingar som redan finns i målkåren hoppas över, liksom kopplingar vars mål saknas eller har ändrats efter jämförelsen. Olösta kopplingar visas med tillgängliga namn och ID:n före och efter importen men sparas inte i databasen. Resultatrapporten finns bara i visaren: spara informationen innan sidan stängs eller en ny import startas. Katalogens inbyggda märkeskopplingar ligger inte i backuptabellen och påverkas inte av importen.

Importen görs i en transaktion och kan användas i en kår som redan innehåller data. Databasen kontrollerar kåradministratörens behörighet. Ett importkvitto gör omförsök med samma urval säkra efter nätverksfel. Om resultatet är okänt, behåll fliken öppen och välj **Försök bekräfta importen igen**. Om fliken stängs eller försöket avbryts, kontrollera kårens innehåll innan du startar en ny import, eftersom en ny import skapar nya kopior. Filens uppgifter hålls i flikens minne och rensas ur visaren vid utloggning eller kårbyte.

Kör även `node --test tests/kar-backup-viewer.test.js tests/kar-backup-sql.test.js`. Databastestet kräver det valfria paketet ovan.

## Aktiviteter

Aktivitetsbiblioteket finns på [aktiviteter.html](aktiviteter.html) och i huvudnavigeringen. Aktiviteter grupperas efter kategori med fällbara, sticky rubriker. Sökning omfattar namn, beskrivning, material och genomförande; kategorier och ägande kår kan filtreras separat. Informationsvyn visar även kopplade märken.

Aktivitetskorten har samma höjd och gemensamt linjerade informationsytor inom varje rad, med namnet överst och tid och märken längst ned. Målgrupper har en reserverad yta även när de saknas. Beskrivningar visas på högst tre rader; öppna kortet för att läsa hela texten.

Sidan använder samma `GTScoutActivities`-modul och databas som märkesbiblioteket. Alla kan läsa aktiviteter. Ledare och admin kan skapa och redigera i sin egen kår, och kopiera en annan kårs aktivitet till en ny aktivitet i den egna kåren. Radering av databasaktiviteter kräver admin i den ägande kåren. Utan skrivbehörighet kan nya egna aktiviteter sparas lokalt; lokala aktiviteter kan redigeras och raderas i webbläsaren.

## Lägerbål

[Lägerbål](lagerbal.html) är ett gemensamt bibliotek som kan läsas utan inloggning. Öppna sökfält och filter med förstoringsglaset, sök på titel eller text, filtrera på kategori och öppna ett kort för att läsa. Poster visas alfabetiskt i de fällbara kategorierna Sång, Rop och Lek. Sidan behöver kunna hämta sångfilen från webbplatsen.

I den öppnade sången finns en delningsknapp som kopierar en länk direkt till sången. Om automatisk kopiering inte fungerar kan länken kopieras manuellt. Mottagaren behöver inte logga in.

Med **+Skapa Lägerbål** kan du skapa en namngiven lista med valfri beskrivning och ordnade sånger, rop och lekar utan ett arrangemang. Listorna kan öppnas, redigeras, kopieras och tas bort. Gästens listor sparas i webbläsaren; inloggade i kåren kan läsa kårens listor och ledare och administratörer kan redigera dem. Vid inloggning får ledare välja vad som ska hända med listor som skapats lokalt. Listor som behålls lokalt syns bara i den webbläsaren tills de delas. Misslyckad synkning visas och ändringen behålls lokalt.

I en öppnad sång, ett rop eller en lek öppnar knappen till vänster om delningsknappen en dialog där du kan välja ett befintligt lägerbål och lägga till posten. Samma behörigheter och lokala sparande gäller som vid redigering av listan.

Varje lägerbål kan delas som en skrivskyddad ögonblicksbild, även utan inloggning. Namn, beskrivning och ordnade titlar finns i länken och kan läsas av alla som har den; senare ändringar påverkar inte länken och den kan inte återkallas. Mottagaren kan öppna sånger som finns i biblioteket. Om länken skulle bli längre än 8 000 tecken behöver beskrivningen eller listan kortas.

Med **Egen titel** kan du även lägga till titlar som inte finns i biblioteket. De kan redigeras med pennknappen, flyttas och tas bort i listan och följer med vid kopiering till ett arrangemang, men länkar inte till biblioteket. Egna titlar fungerar även när biblioteket inte kan hämtas. Äldre appversioner kan visa dem som saknade biblioteksposter; ladda om appen på alla enheter.

ID-prefixet `custom:` är reserverat för egna titlar och får inte användas i sångbiblioteket.

För synkning kör du [db/lagerbal-planering.sql](db/lagerbal-planering.sql) efter [db/schema.sql](db/schema.sql) i varje Supabase-miljö. Listorna lagras separat från det gemensamma sångbiblioteket och använder sparade reservtitlar om sångfilen eller en enskild post saknas.

Sångerna underhålls i [data/sanger.json](data/sanger.json): varje post har ett unikt `id`, `titel`, `kategori` (`Sång`, `Rop` eller `Lek`), `text` med radbrytningar och valfri `info` som visas med posten. Lägg bara till texter som är fria att publicera eller där tillstånd finns. Det finns ännu ingen redigering i appen eller databassynkning.

Skriv `**text**` i sångtexten för att visa texten i fetstil. Markeringen gäller inom en rad; radbrytningar bevaras som tidigare.

## Arrangemang

Arrangemang (till exempel hajker, övernattningar och läger) hanteras separat från terminsplaneringarna. De kan innehålla ett datumspann, en dagsagenda med måltider, aktiviteter och fria programpunkter, status, anteckningar och erfarenheter efteråt. Recept och aktiviteter väljs från respektive bibliotek; egna poster går också att skriva in.

### Materialmallar

Från arrangemangssidan öppnas **Kårens materialmallar**. En mall innehåller materialrader med valfri grupp och beskrivning, antal och valfri vikt per styck eller paket i kilogram. En rad kan även ha en lista med delar som ingår i enheten, till exempel innehållet i ett Murrikka-set. Delarna visas som innehåll men får ingen egen vikt eller släpfördelning; vikten på raden avser hela enheten och ska inte dubbelräknas.

Inloggade med kårtillhörighet kan läsa mallarna. Ledare och administratörer kan skapa, redigera och ta bort dem. Om en annan användare har ändrat samma mall nekas en äldre sparning; kopiera eventuella osparade ändringar och ladda om sidan. Databasen stoppar äldre appversioner från att skriva bort grupperade delar. Mallarna sparas i databasen och är inte tillgängliga i lokalt läge. De ingår i kårbackup och återställning men kan ännu inte kopieras selektivt från backupvisaren.

Kör [db/materialmallar.sql](db/materialmallar.sql) efter [db/schema.sql], kör om [db/arrangemang.sql](db/arrangemang.sql) och sedan [db/kar-backup.sql](db/kar-backup.sql) i varje Supabase-miljö innan den uppdaterade webbplatsen används. Äldre säkerhetskopior kan fortfarande återställas med tomt mallregister.

### Släpregister

Från arrangemangssidan öppnas **Kårens släpregister**. Inloggade kårmedlemmar kan se registret, och ledare och administratörer kan hantera släp och deras tillåtna lastvikt. Lastvikten kan lämnas okänd. Registret kräver inloggning och kårtillhörighet, ingår i kårbackup och kan inte kopieras selektivt från backupvisaren.

Kör [db/slap.sql](db/slap.sql) efter [db/schema.sql](db/schema.sql) och därefter [db/kar-backup.sql](db/kar-backup.sql) i varje Supabase-miljö. Äldre säkerhetskopior kan återställas med tomt släpregister. Kontrollera alltid släpets aktuella registreringsuppgifter och ekipagets förutsättningar separat.

### Planering av arrangemang

Välj en eller flera avdelningar per arrangemang. Varje agendapost kan vara gemensam eller riktas till ett urval, och dagsvyn visar posterna i tidsrader med avdelningskolumner.

En programpunkt av typen Lägerbål kan innehålla flera sånger, rop och lekar från lägerbålsbiblioteket. Sök och välj poster och ändra deras ordning med pilarna. Du kan också välja ett planerat lägerbål: dess sånglista kopieras in och kan ändras utan att originalet påverkas. Ändringar eller radering av originalet påverkar inte programpunkten. Listan visas i programpunktens detaljvy och på planeringsutskriften; i detaljvyn kan en tillgänglig post öppnas i biblioteket. Valen sparas med reservtitlar om en post försvinner eller biblioteket inte kan hämtas. Äldre appversioner känner inte igen typen och kan ta bort valen vid sparning, så ladda om appen på alla enheter innan arrangemanget redigeras.

Soluppgång och solnedgång visas per dag i schemats dagsrubriker och i helhetsschemat, på arrangemangskortet (första och sista dagen) samt i utskrifternas dagsrubriker och schemaöversikt. Tiderna räknas på arrangemangets koordinater om de angivits i formulärets frivilliga fält (till exempel `56.6994, 12.7439`), annars på kårens hemmaplats. Hemmaplatsen anges som latitud och longitud per kår på admin-sidan och styr även soltiderna för möten i planeringen; utan angivna koordinater används Gullbrandstorp som standard. Vid midnattssol eller polarnatt visas ingen tid. Kör den uppdaterade [db/schema.sql](db/schema.sql) i varje Supabase-miljö för att slå på hemmaplatsen – äldre databaser utan koordinatkolumner fortsätter fungera med standardplatsen. Koordinaterna sparas i arrangemangets befintliga JSON-data utan databasändring.

Under Deltagare anges antal scouter, ledare och medföljande föräldrar per vald avdelning samt övriga funktionärer, som ingår i ledarantalet. Föräldrar räknas separat och ingår i det totala deltagarantalet, exempelvis för Spårare. Föräldraantal börjar på noll, även för befintliga arrangemang. Avdelningen Ledare har endast ledarantal och kan användas för rena ledararrangemang. Varje person ska räknas en gång, antingen under sin avdelning, Ledare eller Övriga funktionärer. Tomma fält betyder att antalet inte är angivet; noll är ett angivet antal. Ofullständiga totaler markeras som preliminära.

Antalen visas på arrangemangskortet och i en fällbar deltagartabell. De kan ändras i arrangemangets formulär eller via pennknappen i deltagarsektionen när redigeringen är upplåst. Under Deltagare per dag anges dagsavvikelser per avdelning och funktionärer. Redigeringsdialogen för varje programpunkt, inklusive måltider, aktiviteter och lägerbål, erbjuder dagens antal eller ett eget antal. Tomma fält ärver enligt Arrangemang → Dag → Programpunkt; noll är ett uttryckligt antal. Ärvt antal omfattar alla arrangemangets avdelningar och funktionärer även om programpunkten riktar sig till färre; ange egna avvikelser vid behov. Antalet visas i programpunktens detaljer och planeringsutskriften. Återställningsknappar tar bort avvikelserna. Dagarnas antal summeras inte till arrangemangets grundantal. Deltagarantal sparas i befintlig JSON-data utan databasändring. Deltagardialogen har intern scroll när dagsfördelningen blir längre än skärmen.

Under **Utrustning och material** kan antal tält och hängmattor anges per avdelning och visas även på planeringsutskriften. Välj **Lägg till från materialmall** för att kopiera mallrader med grupp, beskrivning, antal, vikt och valfria innehållsdelar till arrangemanget. Kopian kan redigeras utan att påverka mallen. För material med känt antal kan samma rad delas mellan flera släp genom att ange antal per släp; återstående antal visas som ofördelat. Rader utan känt antal kan bara tilldelas som en helhet till ett släp. Packlistan grupperar utrustning per släp och visar kitens innehåll direkt under respektive enhet; ofördelad utrustning visas separat. På varje tilldelning finns en stor mobilvänlig kryssruta för att markera hela tilldelningen packad. Packstatus sparas med arrangemanget och visas även i utskriften. Om fördelning eller antal ändras måste berörd tilldelning prickas av igen. Lastplanen visar känd vikt per släp, varnar om känd vikt överstiger släpets angivna lastkapacitet och markerar okända vikter/antal samt ofördelade rader. Tält, aktivitetsmaterial och programpunkter ingår inte i viktsummorna. Det är ett planeringsstöd, inte en kontroll av laglig eller säker last. Kör om [db/arrangemang.sql](db/arrangemang.sql) och ladda om appen på alla enheter innan packstatus används; databasspärren skyddar packstatus från äldre appversioner.

Under **Anmälda** sparas eller ångras ändringar för varje deltagare separat. Om en ändrad rad stängs kan du välja att spara, kasta ändringarna eller fortsätta redigera. Osparade ändringar finns bara kvar i den öppna sidan. Undvik att redigera samma deltagarlista samtidigt i flera flikar eller på flera enheter, eftersom listan synkas som en helhet.

Under **Skriv ut** finns **Deltagare och anmälningar · A4** med planerade antal, namngivna deltagare och deras status, avprickningsrutor samt avvikelser per programpunkt. I förhandsvisningen kan flera statusar och grupper väljas; urvalet gäller namngivna personer även i avvikelserna, medan planerade antal inte filtreras. Deltagarna sorteras efter grupp, status och namn. Planerade antal och anmälningar redovisas separat. Kommentarer tas bara med om valet i förhandsvisningen markeras; de kan innehålla känslig information. Namngivna uppgifter kräver inloggning och kårtillhörighet och ingår inte i delade arrangemang. Om deltagarlistan inte är tillgänglig anges orsaken i rapporten.

Klicka på ett länkat recept i måltidslistan för att öppna det i en modal på arrangemangssidan, med ingredienserna skalade till måltidens effektiva deltagarantal inklusive föräldrar och funktionärer. Varje recept i en måltid får en egen länk. Om deltagarantal saknas används receptets grundantal; ofullständiga antal markeras som preliminära i länkens verktygstips. Portionsantalet kan fortfarande ändras i receptvyn. Modalen stängs med krysset, ett klick på bakgrunden eller Escape. Måltider utan receptkoppling visas som vanlig text, eller som redigerbara poster när redigeringen är upplåst.

Ansvariga läggs till per roll med namn och beskrivning. Standardroller och grundbeskrivningar underhålls i [data/arrangemang-roller.json](data/arrangemang-roller.json); egna rollmallar sparas lokalt och roller som används följer med arrangemangets synkade data. En ansvarspost kan också vara enbart fritext.

Under Måltider öppnar Inköpslista en egen flik för arrangemangets alla måltider. Ingredienser skalas separat till varje måltids effektiva antal och lika ingrediensnamn med kompatibla enheter summeras. Måltider med uttryckligt nollantal bidrar inte till inköpsmängderna. Ett recept som används vid flera måltider räknas vid varje måltid. Listan går att bocka av och skriva ut. Manuell ändring av inköpsvyns deltagarantal använder ett tillfälligt gemensamt antal för alla måltider; Använd planerade antal återställer beräkningen utan att ändra arrangemanget. Måltider utan recept, saknade recept och oklara ingrediensmängder markeras under Kontrollera underlaget. Inga nya databastabeller behövs.

Visa måltidsfördelning expanderar inköpslistan åt höger med en kolumn per måltid i datum- och tidsordning. Kolumnrubrikerna visar veckodag, måltid och recept, utan datum, år eller tid. Varje ingrediensrad visar totalen och delmängderna från respektive måltid; flera recept inom samma måltid summeras i den kolumnen. Tabellen kan rullas horisontellt utan att hela sidan blir bredare. Avbockningar behålls när fördelningen öppnas och stängs. Utskrift använder den kompakta totalsammanställningen.

Arrangemangens övriga innehåll har en lokal kopia i webbläsaren. För synkning mellan kårens användare kör du `db/arrangemang.sql` i samma Supabase-projekt efter `db/schema.sql`. Läsning av kårens arrangemang kräver inloggning och kårtillhörighet; redigering och delning kräver ledar- eller administratörsroll. Den valfria namngivna deltagarlistan, personkommentarer och matallergier lagras bara separat i databasen, kan läsas av inloggade användare i kåren och kan bara ändras av ledare eller administratörer. Allergier visas i måltidssammanställningen, inköpslistan och köksutskriften. Delade arrangemang visar inte deltagarlistor, kommentarer, allergier eller deltagarantal och kan visas av alla med länken utan inloggning. Lokala ändringar i övriga arrangemangsuppgifter synkas när användaren kan skriva och nätverket är tillgängligt.

**Arkivering:** Kåradministratörer kan arkivera arrangemang. Arkiverade arrangemang visas separat och kan inte redigeras, men ledare och administratörer kan kopiera dem som nya arrangemang och justera datumen. Kåradministratörer kan även permanent radera arkiverade arrangemang för städning. Namngivna deltagare, anmälningsstatusar, kommentarer och matallergier raderas vid arkivering, och delningslänken stängs. Övrig planering, inklusive anteckningar, checklistor, ansvariga, program, erfarenheter och aggregerade deltagarantal, behålls för framtida bruk. Kontrollera att anteckningarna inte innehåller personuppgifter. Varken arkivering eller permanent radering kan ångras. Kör om [db/arrangemang.sql](db/arrangemang.sql) efter [db/schema.sql](db/schema.sql) i varje Supabase-miljö för att installera databasfunktionerna och skyddet mot äldre klienter.

Deltagare kan ha status Planerad, Anmäld, Kan inte eller Vet ej. Vet ej ärvs till programpunkter på samma sätt som Planerad, men visas och räknas separat. Äldre appversioner känner inte igen Vet ej och kan ändra statusen vid sparning av deltagarlistan, så ladda om appen på alla enheter och i alla flikar innan statusen används.

Med **Klistra in flera** kan ledare kopiera tabulatorseparerade kolumner från exempelvis Excel till en egen dialog: Namn, Grupp, Status och valfri Kommentar. Rubrikraden är valfri. Grupp och status måste motsvara valen i appen; fel visas per rad och måste rättas före import. Förhandsgranska innan **Lägg till alla** sparar deltagarna tillsammans med eventuella osparade ändringar i listan. Namn får förekomma flera gånger, så granska eventuella dubbletter. Importen ändrar inte arrangemangets numeriska deltagarantal.

## Utvecklingstrappan

På skärmar upp till 600 px visas Detaljer som standard, även när skärmen växlar från bred till smal. Bredare skärmar startar i Översikt. Visningsläget kan ändras med knapparna i verktygsfältet. Verktygsfältet är dolt som standard på smala skärmar; ett manuellt val att visa eller dölja det sparas separat i webbläsaren.

## Årshjul

Växla mellan Översikt och Detaljer med knapparna till vänster under årshjulets rubrik och datum, i samma stil som utvecklingstrappan. Detaljer (standard) förstorar hjulet upp till 1 100 px för tydligare ringar och texter, med vanlig sidrullning. Översikt anpassar storleken efter tillgänglig bredd upp till 750 px, utan begränsning utifrån skärmhöjden. Mobilvyn begränsas alltid av tillgänglig bredd. Valet sparas som en personlig vyinställning i webbläsaren och ändrar inte kårens data.

Ringfiltren finns i dropdownen Visa ringar i verktygsfältet. Den är stängd från början och innehåller samma val för enskilda ringar och avdelningar. Listan öppnas under sitt filterfält utan att ändra verktygsfältets layout och kan rullas vid många ringar. Händelselistan använder samma layout i Översikt och Detaljer: datum först, sedan händelsenamn, ring och övrig information, med en vänsterkant i ringens färg. I Detaljer ligger listan under hjulet med vanlig sidrullning. I Översikt på skärmar från 1200 px ligger listan till höger, med samma höjd som hjulkortet och intern rullning; på mindre skärmar ligger den under.

På skärmar upp till 600 px finns Fäll ihop/Visa ovanför händelselistan, i samma stil som för märkeskategorierna. Knappen fäller ihop eller öppnar alla månader och är synkroniserad med motsvarande val i hamburgermenyn.

Årshjulets filterrad är dold som standard på skärmar upp till 600 px och synlig på bredare skärmar. Ett manuellt val att visa eller dölja raden sparas i webbläsaren och bevaras mellan sidbesök och byte av visningsläge. Detaljläget döljer alltid raden tillfälligt utan att ändra det sparade valet. Rubriken ovanför hjulet är också väljaren för årshjul, alltid synlig utanför filterraden, och visar vilket av kårens hjul som är valt samt dess position i listan.

I detaljläget döljs bannern, huvudnavigeringen, sidans introduktion och filterraden för att ge hjulet mer plats. Den blå översta raden med inloggning finns kvar. Växla till Översikt för att visa de dolda delarna igen; filtervalen bevaras.

Knappen + Händelse finns i sidans gröna banner, med samma placering som knappen för att skapa en aktivitet på aktivitetssidan. Under Funktioner i hamburgermenyn finns också + Händelse, som öppnar samma formulär och har samma behörighetskrav.

Klicka på årtalet i hjulets mitt för att ändra visningsår i en dialog, även i detaljläget. Årtalet kan också aktiveras med Enter eller mellanslag. För verksamhetsår ändras startåret. Valet sparas bara i den egna webbläsaren och kräver inte redigeringsbehörighet.

Klicka i en månadssektor för att lägga till en händelse med start- och slutdatum förifyllda till månadens första dag. Den klickade ringen förväljs, både i dess färgade yta och i den vita delen med ringnamnet. I en summerad ring förväljs ringen själv; valet kan ändras i formuläret om händelsen ska tillhöra en underring. Sektorerna kan även aktiveras med Enter eller mellanslag och kräver samma redigeringsbehörighet som + Händelse. Klick på en befintlig händelse öppnar fortfarande den händelsen.

Årshjulet finns på [arshjul.html](arshjul.html). En ring kan ha egna händelser och underringar på en nivå. I ringens inställningar väljer man om underringarnas händelser ska summeras i ringen eller visas i separata ringar. Ringfilter kan väljas enskilt eller för en hel grupp. Befintliga hjul med grupperade avdelningar konverteras automatiskt till ringen Avdelning, och avdelningarna blir dess underringar; händelser, färger och det tidigare visningsläget bevaras. Välj vilka ringar som ska ingå när ett hjul skapas och ändra urvalet senare i Inställningar. Ange även verksamhetsårets startmånad när hjulet skapas eller ändras senare. Synkning av arrangemang är aktiverad som standard för ringen Arrangemang och avstängd för övriga ringar, men kan ändras per ring. Befintliga hjul fortsätter att synka arrangemangsringen som tidigare. När synkning stängs av väljer man om redan synkade händelser ska behållas som vanliga händelser eller tas bort. Synkade fält är skrivskyddade i årshjulet; uppdatera källdata i arrangemanget medan synkningen är aktiv. Ett hjul kan ha valfritt antal färgkodade ringar, till exempel avdelningar, styrelse, kårgemensamt, arrangemang och den förvalda ringen Terminer för vårtermin, hösttermin, jullov och sommaruppehåll. Ringar med händelser kan inte tas bort förrän händelserna har flyttats eller tagits bort. En ring med underringar måste först göras tom på underringar. Avdelningsringarna använder scoutavdelningarnas standardfärger; varje sådan ring kan också välja en ljusare alternativfärg eller en egen färg. Händelser kan använda ringens färg, en ljusare eller mörkare nyans eller en egen färg, och kopieras från händelselistan till nästa kalenderår med kopieraknappen. Via hamburgermenyn kan alla eller valda händelser i aktuell period kopieras samlat; listan grupperas per månad och händelser som redan har en kopia hoppas över. Nya kopior markeras tills de redigeras eller markeras som kontrollerade. Äldre hjul får Terminer-ringen automatiskt och deras tidigare standardfärger för avdelningarna uppdateras varsamt. Övriga ringar kan visas och döljas oberoende av varandra. Händelser har datum eller datumintervall, ring, ansvarig, plats och anteckningar.

Välj kalenderår eller verksamhetsår. Verksamhetsåret har en valbar startmånad, och år, startmånad samt valda ringar styr den egna vyn. Årshjul sparas lokalt och kan synkas till Supabase; användare i kåren kan läsa, medan ledare och administratörer kan skapa och redigera delade hjul. En administratör väljer kårens standardårshjul via **Välj standardårshjul** i hamburgermenyn; valet gäller alla i kåren. Om inget standardhjul är valt öppnas det första hjulet alfabetiskt, och om det valda hjulet tas bort återgår valet automatiskt. För databaslagring kör du `db/arshjul.sql` efter `db/schema.sql` i samma Supabase-projekt, även för att lägga till standardhjulsinställningen i befintliga installationer. Utan inloggning kan årshjul skapas och redigeras lokalt i webbläsaren.

I ringens inställningar kan **Synka från annat årshjul** samla händelser från en eller flera valda ringar i ett annat årshjul inom samma kår. Exempelvis kan kårens Styrelse-ring hämta från Ordförande, Kassör och Sekreterare i styrelsens årshjul. Källringarna visas hierarkiskt med underringar indragna direkt under sin rotring. Varje vald källring på rotnivå har ett eget val **Ta med underringar** till höger på samma rad, oberoende av källhjulets visningsfilter. Valet visas inte för underringar. Nya ringar väljs inte automatiskt, men nya underringar följer med om deras förälder är vald och alternativet är aktiverat för just den rotringen. Befintliga kopplingar med det tidigare gemensamma valet behåller sitt urval. Målringen behåller sitt namn och sin färg och kan även ha egna händelser. Synkningen är enkelriktad: hämtade händelser är skrivskyddade och visar sin källa med länken **Öppna i källårshjulet**. Kedjade kopplingar stöds, men cirkulära kopplingar och kopplingar mellan olika kårer blockeras. Alla datum följer med; vald visningsperiod begränsar bara vad som visas.

I årshjulets inställningar visas en diskret text under namnet på ringar med aktiverad synkning: **Synkar från arrangemang**, **Synkar från avdelningsmöten** eller **Synkar från årshjul: [namn]**. Alla aktiverade källor visas om ringen har flera, även för underringar och ringar som ännu saknar händelser.

I det interaktiva hjulet har synkade händelser ett glest diagonalt ljust mönster ovanpå sin vanliga färg. Egna händelser är helfärgade. Mönstret används för alla tre källtyper: andra årshjul, arrangemang och avdelningsmöten. En teckenförklaring visas under hjulet när den valda perioden och ringurvalet innehåller synkade händelser. Vid hovring eller tangentbordsfokus visas rubrik, datum och källa under hjulet; tryck eller Enter öppnar händelsens dialog som tidigare.

Om ett källårshjul redan hämtar från målhjulet, direkt eller via andra årshjul, är det inaktivt i hjulväljaren och märkt **hämtar redan från det här årshjulet**. Hjälptexten förklarar att händelserna annars skulle skickas runt mellan hjulen. Skyddet gäller mellan hela årshjul. Om en sådan koppling redan finns sparad gråmarkeras och låses även dess källringar med en förklaring. Välj ett annat källårshjul eller ta bort den andra synkningen först. Samma kontroll görs även när inställningen sparas.

Underringar som inkluderas via en rotring visas ikryssade och låsta med texten **Ingår via [rotring]**. När **Ta med underringar** stängs av återställs underringarnas tidigare manuella val, även efter att inställningarna sparats. Sammanfattningen **Hämtas** visar det faktiska urvalet och förklarar att händelserna samlas i målringen utan att nya underringar skapas.

Ändringar och borttagningar av källhändelser uppdaterar de sparade kopiorna vid inläsning eller ändringar i samma webbläsarvy. När källan eller ringurvalet ändras, eller synkningen stängs av, väljer man om berörda kopior ska behållas som egna händelser eller tas bort. Saknas källhjulet eller en vald källring visas en varning och befintliga kopior behålls tills kopplingen ändras. Kopiering till nästa år skapar fristående händelser. Lokala årshjul utan kårtillhörighet kan också kopplas till varandra.

Synkningen sker i webbläsaren, inte på servern. Ledare och administratörer sparar uppdaterade kopior; övriga kårmedlemmar kan se uppdateringar utan att skriva till databasen. Publika delningslänkar och utskrift använder målhjulets innehåll. En publik länk visar senast sparade kopior och ger inte åtkomst till hela källhjulet. Allt innehåll från valda ringar, inklusive ansvarig, plats, anteckningar och att göra-listor med uppgiftsansvariga, blir därmed synligt om målhjulet delas. Omedelbara uppdateringar mellan webbläsare eller till delningslänkar kräver en framtida serverbaserad lösning. Funktionen använder befintlig JSON-lagring; se driftsättningsanvisningen nedan för formatskyddet.

Vid överföring från arrangemang begränsas årshjulets kopia till 120 tecken för titel, 100 för ansvarig, 120 för plats och 2 000 för anteckningar. Originaltexten i arrangemanget ändras inte. Samma normalisering används vid jämförelse och sparning, även när kapningen sker vid ett blanksteg. Automatisk synk för ringar där den är aktiverad körs vid inläsning och ändrade källdata, inte när en sparning kvitteras. Migrering och arrangemangsuppdatering samlas i samma sparning per hjul. Skrivningar för samma hjul utförs i ordning; gamla svar får inte skriva över senare lokala ändringar eller återställa data efter utloggning.

Ringar läggs till med knappen + Ring i Inställningar eller Nytt årshjul. Lägg till en underring via plusknappen vid en ring, eller välj ring i ringdialogens placeringslista. Underringar kan inte få egna underringar. Välj på varje ring om underringarnas händelser ska summeras eller visas separat. Ordningen ändras med upp/ner-knappar eller genom att dra ringar; ringar flyttas inom sin egen nivå och flytt av en ring flyttar hela gruppen. På smala skärmar ligger rotringens knappar direkt under dess namn, före underringarna, och finns kvar när gruppen fälls ihop. Redigera eller ta bort ringar via pennknappen; ringar med händelser kan inte tas bort. En ring kan inte tas bort medan den har underringar. När ringdialogen sparas eller stängs återgår du till årshjulets dialog med övriga inmatningar bevarade. Ringändringarna sparas först när årshjulet sparas; stäng årshjulets dialog för att avbryta. Förvalda ringar läggs till via samma dialogers ringurval.

Under **Utskrift → Skriv ut...** i årshjulets hamburgermeny finns två utskriftslayouter med förhandsvisning och webbläsarens utskriftsdialog:

- **Årshjul – A3 liggande** skriver ut ett hjul på ett blad för vald period, med aktuella ringfilter och varje rings valda visningsläge för underringarna. Om hjulet har en publik delningslänk läggs en QR-kod till länken nere till vänster på utskriften. Skapa eller kontrollera delningslänken innan utskrift; den som skannar kan visa det skrivskyddade hjulet. Hjulet har samma jämnbreda ringar, ljusa ringbakgrunder, ringnamn och färgade händelsebågar som skärmhjulet. Varje händelse visas en gång som en sammanhängande båge över hela datumintervallet, även över månadsgränser. Korta händelser förstoras till minst sju dagars bredd som på skärmen. Överlappande händelser får separata spår utan klickbara överflödesmarkeringar. Händelsens namn prioriteras, radbryts och får använda hela rutan. I smala sektorer vänds texten från hjulets mitt och utåt för att utnyttja utrymmet bättre. Textstorleken anpassas och faktisk textbredd mäts i webbläsaren. Datum visas bara om hela datumintervallet får plats efter namnet. Ringnamn, plats och ansvarig visas därefter om de ryms i sin helhet. Endast namn som ändå inte ryms kortas med ….
- **Alla händelser – A4 stående** listar samtliga händelser i vald period, även i dolda ringar, kronologiskt per månad. Varje händelse listas en gång med fullständig titel, datumintervall, ring, ansvarig, plats, anteckningar och eventuell kontrollmarkering. Listan kan fortsätta över flera blad.

Händelser utan överlapp använder hela ringens bredd även i summerade ringar. Spåren för överlappande händelser anpassas separat för varje sammanhängande grupp av överlapp, så att övriga händelser inte blir smalare.

A3-bladet har en färgkodad aktivitetslista bredvid hjulet i stället för ringförklaring och läsanvisningar. Den följer ringfiltren och visar varje händelse en gång i datumordning med månadsrubriker, fullständigt namn, datumintervall och ring. Händelser över flera månader listas under sin första synliga månad i perioden. Månadsrubriken hålls ihop med månadens första händelse. Listan börjar med 12 punkters text. Om den inte ryms döljs först ringnamnen på alla aktiviteter för att spara rader; färgmarkeringarna finns kvar. Därefter minskas vid behov textstorleken i steg om en halv punkt till minst 7 punkter. Om alla aktiviteter ändå inte ryms visas så många hela poster som möjligt och en tydlig uppgift om hur många som återstår. Alla valda händelser finns fortfarande i hjulet; välj den separata A4-listan för hela listan och fullständiga uppgifter.

Utskrift kräver inte redigeringsbehörighet och fungerar även i delade årshjul. Välj föreslaget pappersformat i utskriftsdialogen och stäng gärna av webbläsarens sidhuvud och sidfot. Förhandsvisningen kan stängas med Stäng eller Escape.

### Återkommande händelser

Hjälp- och infotexter i årshjulets dialoger visas med mindre text i diskreta ljusgrå rutor. Varningar, fel och statusmeddelanden har kvar sin tydligare utformning.

Flyttade tillfällen visar **Flyttad från [datum]** direkt under datumfälten. Tillfällen som följer seriens datum visar ingen sådan text, även om exempelvis plats eller anteckningar har ändrats.

I händelseformuläret kryssar du i **Återkommande** för att öppna en separat dialog med upprepningsregeln. Där väljer du **Upprepas**:

- Varje vecka, på vald veckodag.
- Varje månad, på ett datum eller den första–femte av en veckodag.
- Varje år, på ett datum, den första–femte av en veckodag i en månad, eller en veckodag i en ISO-vecka.

Välj **Använd regel** för att återgå till händelsen med en kort sammanfattning och knappen **Ändra regel**. Avbryt, krysset, Escape eller klick utanför regeldialogen behåller tidigare regel och alla inmatningar i händelsen. Om en ny upprepning avbryts förblir kryssrutan omarkerad. Avmarkera **Återkommande** för att ta bort upprepningen. Regeln sparas först när själva händelsen sparas.

Exempelvis kan städdagen ligga på söndag vecka 46 varje år och ett annat möte på tredje torsdagen i september. Startdatum är seriens tidigaste datum; slutdatum i det vanliga datumspannet bestämmer tillfällenas längd. Upprepningen har ett separat valfritt sista datum för tillfällenas start. Om den 29:e–31:a saknas används månadens sista dag, utan att följande månaders grunddatum ändras. Årligen den 29 februari blir alltså den 28 februari vanliga år. En femte veckodag som saknas i månaden eller vecka 53 som saknas i ISO-året hoppas över.

Klick på ett återkommande tillfälle i redigeringsläge visar först frågan **Vad vill du redigera?** Välj **Bara detta tillfälle** eller **Hela serien** innan redigeringsdialogen öppnas. Dialogens rubrik visar sedan **Redigera tillfälle** eller **Redigera serie**; inget omfattningsval finns i själva formuläret. Avbryt, krysset, Escape eller klick utanför frågan öppnar ingen redigering och ändrar inga data. I skrivskyddat läge öppnas tillfället direkt för visning. Via listan **Återkommande serier** öppnas hela serien direkt. Datum, rubrik, ansvarig, plats och anteckningar kan avvika för ett tillfälle utan att seriens grundmönster ändras. Ring och färg ändras för hela serien. Ändrade grunduppgifter ärvs av tillfällen där just det fältet inte har ett undantag.

**Ställ in tillfället** döljer bara det tillfället. **Återställ till seriens mönster** tar bort ett undantag. Under **Återkommande serier** i händelselistan finns alla serier i valda ringar, även när de saknar tillfällen i visningsperioden eller alla tillfällen har ställts in. Öppna serien där för att hantera och återställa även inställda tillfällen. Att ändra grundregeln eller seriens startdatum kräver bekräftelse om undantag finns: undantagen tas då bort, inklusive inställda tillfällen. Borttagning av hela serien tar även bort alla undantag. Redigering av ”detta och kommande tillfällen” ingår inte.

Återkommande händelser behöver inte kopieras till nästa år och ingår inte i kopieringsfunktionen. Befintliga fristående årskopior konverteras inte automatiskt; ta bort överflödiga kopior om en sådan händelse görs återkommande.

Serier och undantag följer med vid synkning från andra årshjul och redigeras i källhjulet. Händelser som hämtas från arrangemang eller avdelningsmöten får däremot inte ett separat återkomstmönster i årshjulet: deras datum styrs av respektive källa. Publik delning och båda utskriftslayouterna använder samma beräkning av tillfällen som skärmen, även för verksamhetsår, flerdagarshändelser och tillfällen som flyttats över en periodgräns.

### Att göra-listor

Egna händelser och serier saknar att göra-lista tills du aktivt väljer **Lägg till att göra-lista** i händelsedialogen. Listan har samma kompakta, hopfällbara layout som i arrangemang, med antal uppgifter i rubriken, kryssruta och borttagningskryss per rad. Varje uppgift har redigerbar text och en valfri ansvarig i fritext. Händelsens ansvarig påverkas inte. Skriv i **Ny uppgift** och välj **Lägg till** eller tryck Enter. Grundlistehämtning och borttagning av hela listan finns under **Inställningar för listan**. Ändringarna sparas först med **Spara**; stäng dialogen för att avbryta. En tillagd lista kan vara tom.

På en serie redigeras en **grundlista**, utan gemensamma avprickningar. Varje tillfälle börjar med grundlistan och alla uppgifter omarkerade. När ett tillfälle med lista sparas får det en egen fullständig lista med egna ansvariga, avprickningar och eventuella tillägg eller borttagningar. Ändringar av grundlistan påverkar bara tillfällen utan sparad lista, även tidigare sådana tillfällen. Sparade tillfälleslistor påverkas inte, inte heller om grundlistan tas bort. För att uppdatera en sparad lista väljer du **Hämta senaste grundlistan**; det ersätter tillfällets lista och nollställer dess avprickningar efter bekräftelse och sparning.

Välj **Aktivera sortering** under **Inställningar för listan** för att visa samma draghandtag och upp-/nedpilar som för ringarna. Sortering är avstängd varje gång händelsedialogen öppnas, för att undvika oavsiktliga flyttar. Det gäller både fristående händelser, seriers grundlistor och enskilda tillfällen. Text, ansvarig och avprickning följer med uppgiften. Ordningen sparas med **Spara** och följer med vid synkning och utskrift. Grundlistans ordning används för tillfällen utan egen sparad lista; redan sparade tillfälleslistor behåller sin ordning.

Tillfälleslistan följer det ursprungliga datumet även om händelsen flyttas. **Ställ in tillfället** och **Återställ till seriens mönster** behåller listan och dess avprickningar. Regel- och startdatumsändringar som skulle göra ett tillfälle med sparad lista ogiltigt blockeras: behåll seriens regel eller skapa en ny serie för det nya mönstret. Listor kan tas bort separat för ett tillfälle utan att grundlistan kommer tillbaka. Vid kopiering av fristående händelser till nästa år, även masskopiering, följer uppgifter och ansvariga med men får nya uppgifts-ID:n och omarkerade kryssrutor.

För synkade händelser visas bara källans lista, skrivskyddad; ingen separat lista kan skapas i årshjulet. Arrangemangens befintliga checklistor hämtas med sina avprickningar. Saknas lista i källan visas ingen lista eller knapp för att lägga till en. Listor från andra årshjul, inklusive seriernas grundlistor och tillfälleslistor, följer med även genom flera synkled och ändras i källårshjulet. Listorna visas även skrivskyddat för läsare och i publika delningslänkar. A4-utskriften tar med uppgifter, avprickningar och ansvariga; A3-hjulet behålls utan uppgiftslistor.

#### Lagring och driftsättning

Inga nya tabeller behövs. En serie lagras som en händelse med `recurrence` och `exceptions` i årshjulets befintliga JSON-data. Regeln har en av sex stödda typer, inte ett fritt RRULE-uttryck. Den begränsade datummotorn ligger i [js/arshjul-recurrence.js](js/arshjul-recurrence.js); den implementerar bland annat den valda regeln att använda månadens sista dag, vilket skiljer sig från vanlig RRULE-hantering av ogiltiga månadsdatum. Undantag nycklas med det ursprungliga startdatumet; flyttade tillfällen behåller därför sin identitet. Genererade tillfällen sparas inte.

Listor lagras i samma JSON som `checklist` (`null` betyder ingen lista, `[]` en aktiv tom lista). Seriens `checklist` är grundlistan; självständiga tillfälleslistor sparas i `occurrence_checklists`, nycklade med ursprungligt datum. Ett uttryckligt `null` för ett tillfälle betyder att listan tagits bort just där. Varje uppgift har `id`, `text`, `responsible` och `done`.

**Kör den uppdaterade [db/arshjul.sql](db/arshjul.sql) i varje Supabase-miljö före driftsättning.** Skriptet är omkörbart och skyddar mot äldre klienter som tappar okända JSON-fält. Årshjul utan listor behåller `recurrence_format: 1` och befintlig dataversion (6 för serier). Hjul med listor uppgraderas till `recurrence_format: 2` och dataversion 7; versionerna sänks inte när sista listan tas bort. Databasens trigger tillåter nu formatuppgradering men nekar nedgradering eller borttagen formatmarkör. En äldre klient får ett fel i stället för att kunna radera listor eller upprepningar. Ladda om sidan vid det felet. Detta databasskydd gäller inte lokal lagring utan databas: undvik äldre flikar och klientversioner även i lokalt läge. Nyare, ännu okända dataformat, ogiltiga regler och ogiltiga uppgiftslistor rapporteras som fel och öppnas inte för redigering.

Kör årshjulens regressionstester med `node --test tests/arshjul-recurrence.test.js tests/arshjul-sync.test.js tests/arshjul-print.test.js tests/auth-sync.test.js`. De använder simulerad databas och kräver ingen anslutning till Supabase.
