/** @jsxImportSource ./i18n */
import { BookOpen, ExternalLink } from 'lucide-react'
import { useApp } from './context'

const studies = {
  workload:['Wat kan een belastingsvergelijking zeggen?', 'Impellizzeri e.a. · 2020', 'Methodologische analyse', 'Een verhouding van trainingsbelastingen bewijst geen oorzakelijk verband met blessures. Puls toont een beschrijvende vergelijking met je eerdere weken.','32502973'],
  hrvWeek:['HRV over meerdere dagen','Plews e.a. · 2014','Onderzoek bij sporters','Herhaalde metingen geven context. Het onderzoek gebruikte lnRMSSD. Puls toont afzonderlijk een eenvoudig gemiddelde van zeven volledige Garmin-nachten.','24334285'],
  nightly: ['Slaap en sport', 'Walsh e.a. · 2021', 'Expertconsensus', 'Stem je slaap af op je eigen behoefte en sportbelasting. Een algemene richtlijn levert geen exacte individuele slaaptijd op.', '33144349'],
  naps: ['Dutjes bij sporters', 'Nature and Science of Sleep · 2021', 'Systematische review', 'Een dutje kan nuttig zijn. Het tijdstip, de duur en je nachtelijke slaap spelen mee. Puls trekt dutjes niet automatisch af van je nacht.', '34194254'],
  guide: ['Trainen met HRV', 'IJERPH · 2021', 'Systematische review en meta-analyse', 'HRV kan helpen bij het afstemmen van trainingen. De beste manier om veranderingen te beoordelen blijft onzeker. De Puls-score en richttijden zijn eigen rekenregels.', '34639599'],
  pace: ['Ademhaling en ervaren stress', 'Fincham e.a. · 2023', 'Meta-analyse van gerandomiseerde studies', 'Sommige ademhalingsoefeningen hingen samen met minder ervaren stress. Het precieze tempo en de minuut in Puls zijn keuzes voor deze oefening.', '36624160'],
  effort: ['Hoe zwaar voelde een sessie?', 'Haddad e.a. · 2017', 'Wetenschappelijk overzicht', 'Bij sessie-RPE vermenigvuldig je je algemene inspanningsscore met de duur in minuten. Vergelijk je eigen sessies. Een aparte score voor spierinspanning is een subjectieve aanvulling.', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5673663/'],
  max: ['Kracht schatten uit herhalingen', 'Onderzoek naar krachtschattingen · 2021', 'Methodeonderzoek', 'De Brzycki-formule schat het gewicht voor één maximale herhaling. Dit veronderstelt een zware set waarbij je bijna geen extra herhalingen meer kon doen. Techniek en oefening beïnvloeden de uitkomst.', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8471343/'],
  age: ['Fitnessleeftijd van Garmin', 'CIRQA · Handleiding', 'Toesteluitleg', 'Garmin gebruikt leeftijd, rusthartslag, intensieve activiteit en BMI of vetpercentage. Deze schatting zegt iets over conditie en voorspelt geen levensduur.', 'https://www8.garmin.com/manuals/webhelp/GUID-D3BE589F-1A6C-4B6F-9ABC-07DB9AA6C739/NL-NL/GUID-6D620475-B643-4701-9953-A76A022C07A8.html'],
  sleep: ['Slaapduur', 'AASM & SRS · 2015', 'Consensus', 'Voor volwassenen van 18 tot 60 jaar is regelmatig minstens zeven uur slapen de algemene aanbeveling. Je persoonlijke behoefte kan verschillen.', '26039963'],
  rhythm: ['Regelmaat', 'National Sleep Foundation · 2023', 'Consensus', 'Een regelmatig tijdstip van inslapen en ontwaken is relevant. De spreiding in Puls is een beschrijving van je ritme. Er is hier geen medische afkapwaarde.', '37684151'],
  review: ['Slaaptijden en gezondheid', 'Chaput e.a. · 2020', 'Systematische review', 'Onderzoek vindt verbanden tussen wisselende slaaptijden en gezondheid. De meeste gegevens zijn observationeel en bewijzen geen oorzaak bij jou.', '33054339'],
  caffeine: ['Cafeïne en slaap', 'Gardiner e.a. · 2023', 'Meta-analyse', 'Cafeïne kan de slaapduur en slaapkwaliteit beïnvloeden. De dosis en het tijdstip spelen mee.', '36870101'],
  dose: ['Het tijdstip van cafeïne', 'Gardiner e.a. · 2025', 'Gerandomiseerde studie', 'De hogere dosis beïnvloedde de slaap sterker. De studie bij 23 jonge mannen geeft geen universeel tijdstip voor je laatste koffie.', '39377163'],
  diary: ['Zelf je nacht bijhouden', 'Carney e.a. · 2012', 'Consensus', 'Een slaapdagboek helpt om je waarnemingen consequent te noteren. Puls gebruikt een verkorte, eigen registratie.', '22294820'],
  stages: ['Wat een wearable kan schatten', 'Chinoy e.a. · 2021', 'Vergelijking met slaaponderzoek', 'De nauwkeurigheid verschilde per toestel en slaapfase. Dit onderzoek testte eerdere toestellen en valideert de CIRQA zelf niet.', '33378539'],
  wear: ['Slaap meten met een band', 'World Sleep Society · 2025', 'Aanbevelingen', 'Bekijk het verloop samen met je eigen ervaring. Consumententoestellen kunnen geen slaapdiagnose stellen.', '40300398'],
  insomnia: ['Aanhoudende slaapproblemen', 'AASM · 2021', 'Klinische richtlijn', 'Bij chronische slapeloosheid zijn algemene slaaptips alleen onvoldoende. Een arts kan onder meer cognitieve gedragstherapie voor slapeloosheid bespreken.', '33164742'],
  wrist: ['Temperatuur aan de pols', 'Martínez-Nicolás e.a. · 2013', 'Observatieonderzoek', 'Omgevingstemperatuur, houding, activiteit en slaap beïnvloeden het temperatuurritme van de huid. Onderzocht bij 103 jongvolwassenen.', '23577201'],
  thermometer: ['Temperatuur en meetplaats', 'Geneva e.a. · 2019', 'Systematische review', 'De plaats van de meting beïnvloedt de lichaamstemperatuur die je afleest. Vergelijk metingen op dezelfde plaats.', '30976605'],
  self: ['Zelf je herstel beoordelen', 'Saw e.a. · 2016', 'Systematische review', 'Bij sporters kan herhaaldelijk bijhouden hoe je je voelt nuttige informatie geven naast de metingen van je toestel. De korte vragen in Puls zijn geen gevalideerde test.', '26423706'],
  hrv: ['Hartslagvariabiliteit en training', 'Bellenger e.a. · 2016', 'Meta-analyse', 'Veranderingen in hartslagvariabiliteit kunnen verschillende oorzaken hebben. Eén HRV-waarde bepaalt je training of herstel niet.', '26888648'],
  responses: ['Training en prestatie', 'Morton, Fitz-Clarke & Banister · 1990', 'Modelonderzoek', 'Na een trainingsprikkel kunnen opbouw en vermoeidheid naast elkaar bestaan. Puls gebruikt de afnemende invloed van vroegere trainingen om je trainingshistoriek te beschrijven.', '2246166'],
  constants: ['Waarom 42 en 7 dagen?', 'Kontro e.a. · 2026', 'Modelonderzoek', 'Veel trainingsplatformen gebruiken deze tijdconstanten. Het zijn rekenkeuzes. Hoe snel je zelf reageert, kan sterk verschillen.', '41650016'],
  limits: ['Wat zegt een trainingscurve?', 'Vermeire e.a. · 2022', 'Wetenschappelijk commentaar', 'De gekozen invoer en beginwaarden beïnvloeden de uitkomst. Een vaste instelling levert geen persoonlijke voorspelling van je prestatie.', '35320776'],
  recovery: ['Trainingsprikkels en herstel', 'Meeusen e.a. · 2013', 'Gezamenlijke consensus van ECSS en ACSM', 'Vooruitgang vraagt zowel belasting als voldoende herstel. Een zware periode kan je prestaties tijdelijk drukken. Trainen om een getal te verhogen is geen doel op zich.', '23247672'],
  oxygen: ['Hoe nauwkeurig is VO₂max?', 'Molina-Garcia e.a. · 2022', 'Systematische review en meta-analyse', 'Schattingen op basis van inspanning zijn gemiddeld nauwkeuriger dan schattingen in rust. Bij één persoon kan de meetfout nog groot zijn. Een klein verschil kan meetruis zijn.', '35072942'],
  vo2Garmin: ['Wanneer schat Garmin je VO₂max?', 'Garmin', 'Toesteluitleg', 'Het toestel, de sport en de beschikbare sensoren bepalen welke schattingen je krijgt. Vergelijk je fietswaarden en je algemene waarden elk binnen hun eigen reeks.', 'https://support.garmin.com/nl-NL/?faq=lWqSVlq3w76z5WoihLy5f8'],
  garminDose: ['Belasting per activiteit', 'Garmin', 'Toesteluitleg', 'Garmin schat hoe belastend een training was aan de hand van het verhoogde zuurstofverbruik na inspanning (EPOC). Puls gebruikt de score per activiteit voor een eigen berekening.', 'https://support.garmin.com/nl-NL/?faq=SEkNpdGyhR917js0qQL3Q6'],
  activity: ['Bewegen en spierkracht', 'Bull e.a. · WHO 2020', 'Richtlijn', 'Voor volwassenen gelden aparte aanbevelingen voor aerobe activiteit en voor spierversterkende oefeningen. De duur van een registratie alleen zegt weinig over intensiteit.', '33239350'],
  strength: ['Krachttraining en gezondheid', 'Momma e.a. · 2022', 'Meta-analyse van cohortstudies', 'Spierversterkende activiteit hangt samen met gezondheidsvoordelen. Deze resultaten voorspellen je individuele risico niet.', '35228201'],
  weights: ['Krachttraining bij gezonde volwassenen', 'Currier e.a. · 2023', 'Netwerkmeta-analyse', 'Verschillende trainingsschema’s kunnen kracht verbeteren. Meer totaal verplaatst gewicht bewijst op zichzelf geen krachtwinst.', '37414459'],
  device: ['Huidtemperatuur in Connect', 'Garmin', 'Toesteluitleg', 'Garmin toont de gemiddelde nachtelijke afwijking ten opzichte van een persoonlijke referentie. Die wordt opgebouwd na meerdere nachten.', 'https://support.garmin.com/nl-BE/?faq=RDXq6E5Iaq9rD1l1kTObf6'],
  band: ['CIRQA en activiteiten', 'Garmin België', 'Toesteluitleg', 'Synchroniseer de band met Garmin Connect. Controleer herkende activiteiten en pas ze daar zo nodig aan.', 'https://www.garmin.com/nl-BE/blog/hoe-gebruik-je-jouw-cirqa-smart-band-om-je-conditie-bij-te-houden/'],
  api: ['Welke gegevens kan Puls ophalen?', 'Garmin Personal API', 'Documentatie', 'De persoonlijke koppeling geeft een selectie van de gegevens uit Garmin Connect door. Een ontbrekende waarde kan dus in Connect wel zichtbaar zijn.', 'https://developer.garmin.com/gc-developer-program/personal/personal-faq/'],
} as const
type Topic = keyof typeof studies
export function Study({id}:{id:Topic}) {
  const [title,who,kind,detail,ref] = studies[id]
  const link = ref.startsWith('http') ? ref : 'https://pubmed.ncbi.nlm.nih.gov/'+ref+'/'
  return <article className="sourceLine">
    <strong>{title}</strong>
    <small>{kind}</small>
    <p>{detail}</p>
    <a className="inline" href={link} target="_blank" rel="noopener noreferrer">{who} <ExternalLink size={15}/></a>
  </article>
}
export function Basis({ids}:{ids:Topic[]}) {
  return <details className="basis">
    <summary><BookOpen size={16}/> Onderbouwing <span>({ids.length})</span></summary>
    {ids.map(id=><Study key={id} id={id}/>)}
  </details>
}
export function SourcesLink() {
  const {open}=useApp()
  return <button className="link" onClick={()=>open('sources')}><BookOpen size={16}/>Bronnen</button>
}
export function Sources(){
  return <>
    <h2 id="modalHeading">Onderzoek en bronnen</h2>
    <p>Puls berekent gemiddelden en verschillen uit je metingen. De uitleg steunt op het onderzoek hieronder. Een verband in je eigen gegevens bewijst geen oorzaak.</p>
    <p>Vergelijkingsperiodes en minimale aantallen metingen zijn keuzes van Puls. Ze hebben geen diagnostische betekenis. De tips zijn bedoeld voor volwassenen.</p>
    <h3 className="divided">Wetenschappelijk onderzoek</h3>
    {(Object.keys(studies) as Topic[]).map(id => studies[id][4].startsWith('http') ? null : <Study key={id} id={id}/>)}
    <Study id="effort"/><Study id="max"/>
    <h3 className="divided">Hoe Garmin meet en deelt</h3><Study id="age"/>
    <Study id="garminDose"/><Study id="vo2Garmin"/><Study id="device"/><Study id="band"/><Study id="api"/>
  </>
}
