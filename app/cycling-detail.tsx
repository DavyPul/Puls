/** @jsxImportSource ./i18n */
import {isHeavy} from './reference'
import {ClimbName,MapOptions,useClimbMap,MapCredit} from './climb-labels'
import {useId,useMemo} from 'react'
import {Activity as Pulse,Bike,Mountain,TrendingUp,Wind,Zap,Heart,Flag} from 'lucide-react'
import {dur,label,number,delta,type Activity} from './core'
import {useApp} from './context'
import {l} from './locale'
import {indexData,recovery,weightAt} from './personal'
import {compareClimb,detectClimbs,priorRides,rideReport,type Climb} from './cycling-analysis'
import {type windOnRoute} from './ride'

export type RideWind=NonNullable<ReturnType<typeof windOnRoute>>
export type RideWeather={id:string;flow?:RideWind}
const t=(n?:number,unit='',digits=0)=>n==null?'–':number(n,digits)+(unit?' '+unit:'')
const signed=(n:number,digits=0)=>delta(n,0,digits)
const minsec=(s:number)=>dur(Math.round(Math.abs(s)),true)

export function ClimbChart({climb:c}:{climb:Climb}){
  const id=useId().replaceAll(':','')
  const h=c.profile.map(p=>p.alt),low=Math.floor(Math.min(...h)/5)*5,high=Math.max(low+5,Math.ceil(Math.max(...h)/5)*5)
  const x=(d:number)=>42+510*d/c.distance,y=(a:number)=>104-90*(a-low)/(high-low)
  const trace=c.profile.map((p,i)=>(i?'L':'M')+x(p.distance).toFixed(2)+' '+y(p.alt).toFixed(2)).join('')
  const color=(g:number)=>g>=9?'var(--rose)':g>=6?'var(--orange)':g>=3?'var(--blue)':'var(--teal)'
  return <div className="climbChart">
    <svg viewBox="0 0 568 132" role="img" aria-label={l('Hoogteprofiel van de beklimming','Climb elevation profile','Höhenprofil des Anstiegs','Profil altimétrique de la montée')}>
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop stopColor="var(--blue)" stopOpacity=".32"/><stop offset="1" stopColor="var(--blue)" stopOpacity=".025"/></linearGradient></defs>
      {[0,.5,1].map(f=><g key={f}><path d={'M42 '+y(low+(high-low)*f)+'H552'} stroke="var(--line)" strokeDasharray="3 4"/><text x="35" y={y(low+(high-low)*f)+4} textAnchor="end">{number(low+(high-low)*f)} m</text></g>)}
      <path d={trace+'L552 104L42 104Z'} fill={'url(#'+id+')'}/>
      {c.profile.slice(1).map((p,i)=>{const a=c.profile[i];return <path key={i} d={'M'+x(a.distance)+' '+y(a.alt)+'L'+x(p.distance)+' '+y(p.alt)} stroke={color(100*(p.alt-a.alt)/(p.distance-a.distance))} strokeWidth="3" fill="none" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>})}
      {[0,.5,1].map(f=><text key={f} x={x(c.distance*f)} y="124" textAnchor={f===0?'start':f===1?'end':'middle'}>{number(c.distance*f/1000,2)} km</text>)}
    </svg>
    <div className="climbLegend">{['0–3%','3–6%','6–9%','9%+'].map((name,i)=><span key={name}><i style={{background:color([0,3,6,9][i])}}/>{name}</span>)}</div>
  </div>
}
function Stat({name,value,accent}:{name:string;value:string;accent?:string}){
  return <div className="cyclingStat"><small>{name}</small><b style={{color:accent}}>{value}</b></div>
}
export function ClimbPanel({a}:{a:Activity}){
  const {data,pref,open,connected,demo,syncDetail,busy}=useApp()
  const {analysis,rows}=useMemo(()=>{
    const analysis=detectClimbs(a.points??[]),previous=priorRides(a,data.acts)
    return {analysis,rows:analysis.climbs.map(c=>({c,match:compareClimb(c,previous)}))}
  },[a,data.acts])
  const maps=useClimbMap(analysis.climbs,demo,false)
  const kg=weightAt(data,a.date)?.weightKg??pref.weight
  const coverage=a.km&&a.km>0?Math.min(100,analysis.coveredMeters/(a.km*10)):undefined
  const missing=analysis.status!=='available'||coverage!=null&&coverage<60&&!rows.length
  return <section className="lab cyclingClimbs">
    <div className="row wrap"><h3 className="inline"><Mountain size={21} color="var(--blue)"/>{l('Beklimmingen','Climbs','Anstiege','Montées')}</h3>
      <span className="climbCount">{number(rows.length)} {l('herkend','detected','erkannt','détectées')}</span>
    </div>
    {rows.length>0&&<div className="cyclingGrid">
      <Stat name={l('Stijging in beklimmingen','Ascent in climbs','Anstiegssumme','Dénivelé des montées')} value={t(rows.reduce((s,{c})=>s+c.gain,0),'m')} accent="var(--blue)"/>
      <Stat name={l('Tijd in beklimmingen','Time climbing','Anstiegszeit','Temps de montée')} value={dur(rows.reduce((s,{c})=>s+c.seconds,0))} accent="var(--violet)"/>
      <Stat name={l('Steilste (gem.)','Steepest (avg.)','Steilster (Ø)','Plus raide (moy.)')} value={t(Math.max(...rows.map(({c})=>c.grade)),'%',1)} accent="var(--orange)"/>
    </div>}
    {missing&&<div className="cyclingEmpty"><Mountain size={28}/><div><b>{l('Onvoldoende GPS- en hoogtegegevens','Not enough GPS and elevation data','Nicht genügend GPS- und Höhendaten','Données GPS et altitude insuffisantes')}</b>
      <small>{l('Puls heeft een aaneengesloten hoogteprofiel nodig. Ontbrekende stukken worden niet geschat.','Puls needs a continuous elevation profile. Missing sections are not estimated.','Puls benötigt ein zusammenhängendes Höhenprofil. Fehlende Abschnitte werden nicht geschätzt.','Puls nécessite un profil continu. Les sections manquantes ne sont pas estimées.')}</small></div></div>}
    {!missing&&!rows.length&&<p>{l('Geen beklimmingen gevonden in de beschikbare gegevens die aan de detectiecriteria voldoen.','No climbs in the available data meet the detection criteria.','Keine Anstiege in den verfügbaren Daten erfüllen die Erkennungskriterien.','Aucune montée dans les données disponibles ne remplit les critères de détection.')}</p>}
    {missing&&!demo&&connected&&a.garminId&&a.detailState!=='no-gps'&&a.detailState!=='done'&&<button className="btn quiet" disabled={!!busy} onClick={()=>void syncDetail(a)}>{l('Activiteitsdetails ophalen','Fetch activity details','Aktivitätsdetails abrufen','Récupérer les détails')}</button>}
    {rows.length>0&&<MapOptions maps={maps} demo={demo}/>}
    {rows.map(({c,match},i)=>{
      const previous=match.previous,change=previous?Math.round(c.seconds-previous.climb.seconds):undefined
      return <article className="climbCard" key={c.start}>
        <ClimbName climb={c} i={i} activity={a} maps={maps}/>
        <div className="climbHeadline"><b>{t(c.distance/1000,'km',2)}</b><span>{t(c.grade,'%',1)}</span><span>{'+'+t(c.gain,'m')}</span></div>
        <ClimbChart climb={c}/>
        <div className="cyclingGrid">
          <Stat name={l('Totale tijd','Elapsed time','Gesamtzeit','Temps écoulé')} value={dur(c.seconds,true)}/>
          <Stat name={l('Gem. snelheid','Avg. speed','Ø Geschwindigkeit','Vitesse moy.')} value={t(c.speed,l('km/u','km/h','km/h','km/h'),1)}/>
          <Stat name={l('Steilste ~100 m','Steepest ~100 m','Steilste ~100 m','Plus raides ~100 m')} value={t(c.maxGrade,'%',1)}/>
          <Stat name={l('Gem. hartslag','Avg. heart rate','Ø Herzfrequenz','FC moy.')} value={t(c.hr,'bpm')} accent="var(--rose)"/>
          <Stat name={l('Gem. vermogen','Avg. power','Ø Leistung','Puissance moy.')} value={t(c.power,'W')} accent="var(--violet)"/>
          <Stat name={l('Gem. cadans','Avg. cadence','Ø Trittfrequenz','Cadence moy.')} value={t(c.rpm,'rpm')} accent="var(--orange)"/>
          {kg&&c.power!=null?<Stat name={l('Vermogen per kg','Power per kg','Leistung pro kg','Puissance par kg')} value={t(c.power/kg,'W/kg',2)}/>:null}
        </div>
        {previous&&change!=null?<div className="climbCompare">
          <div className="row wrap"><b style={{color:change<0?'var(--green)':change>0?'var(--orange)':'var(--blue)'}}>{change===0?l('Zelfde tijd','Same time','Gleiche Zeit','Même temps'):minsec(change)+' '+(change<0?l('sneller','faster','schneller','plus rapide'):l('trager','slower','langsamer','plus lent'))}</b>
            <small>{l('Vorige passage','Previous ascent','Vorherige Auffahrt','Montée précédente')} · {label(previous.activity.date)}</small></div>
          <div className="row wrap"><small>{l('Vorige tijd','Previous time','Vorherige Zeit','Temps précédent')} {dur(previous.climb.seconds,true)}</small><small>{l('Beste eerdere tijd','Best previous time','Beste frühere Zeit','Meilleur temps précédent')} {dur(match.best?.climb.seconds,true)} · {match.count}×</small></div>
          <button className="link" onClick={()=>open('activity',undefined,previous.activity.id)}>{l('Bekijk eerdere rit','View previous ride','Frühere Fahrt ansehen','Voir la sortie précédente')}</button>
        </div>:<small>{l('Nog geen vergelijkbare beklimming in je recente ritten.','No matching climb in your recent rides yet.','Noch kein vergleichbarer Anstieg in deinen jüngsten Fahrten.','Aucune montée comparable dans vos sorties récentes.')}</small>}
      </article>
    })}
    {rows.length>0&&<MapCredit/>}
    {coverage!=null&&<small>{l('Hoogte en GPS beschikbaar voor circa','Elevation and GPS available for about','Höhe und GPS verfügbar für ca.','Altitude et GPS disponibles pour environ')} {number(coverage)}% {l('van de afstand.','of the distance.','der Strecke.','de la distance.')}</small>}
    <small>{l('Geschat uit meetpunten: minstens 250 m, 15 m netto stijging en 3% gemiddeld; korte vlakkere stukken tellen mee. Tijden bevatten stops. Vergelijking via dezelfde GPS-beklimming, maximaal 30 eerdere ritten.','Estimated from samples: at least 250 m, 15 m net gain and 3% average; short flatter sections included. Times include stops. GPS comparison uses up to 30 previous rides.','Aus Messpunkten geschätzt: mindestens 250 m, 15 m Nettoanstieg und 3% im Mittel; kurze flachere Abschnitte zählen mit. Zeiten inkl. Stopps. GPS-Vergleich mit bis zu 30 früheren Fahrten.','Estimé à partir des points : au moins 250 m, 15 m de dénivelé net et 3% en moyenne ; courts replats inclus. Temps avec arrêts. Comparaison GPS sur 30 sorties précédentes maximum.')}</small>
  </section>
}

function ReportLine({icon:Icon,name,value,detail,color}:{icon:typeof Bike;name:string;value:string;detail?:string;color?:string}){
  return <div className="cyclingReportLine"><span className="cyclingReportIcon" style={{color:color??'var(--sub)'}}><Icon size={20}/></span>
    <div><small>{name}</small><b style={{color}}>{value}</b>{detail&&<small>{detail}</small>}</div>
  </div>
}
export function CyclingReport({a,weather}:{a:Activity;weather?:RideWeather}){
  const {data,today}=useApp()
  const {r,rec}=useMemo(()=>({r:rideReport(a,priorRides(a,data.acts)),rec:recovery(indexData(data),a,today)}),[a,data,today])
  const wind=weather?.id===a.id&&weather.flow?weather.flow:r.wind
  const p=r.pacing,d=r.drift,c=r.comparison
  const matched=c?.speed!=null&&c.priorSpeed!=null&&c.priorSpeed>0?(c.speed/c.priorSpeed-1)*100:undefined
  const ridePeak=r.peak==null?undefined:Math.round(r.peak)
  const previousPeak=r.previousBest==null?undefined:Math.round(r.previousBest)
  const isRecord=ridePeak!=null&&previousPeak!=null&&ridePeak>previousPeak+1
  const comparablePower=c?.power!=null&&c.priorPower!=null&&c.power>0&&c.priorPower>0&&Math.abs(c.power/c.priorPower-1)<=.05
  const difference=c?.hr!=null&&c.priorHr!=null?c.hr-c.priorHr:undefined
  const missing=l('Onvoldoende meetgegevens','Insufficient data','Zu wenige Messdaten','Données insuffisantes')
  const windLabel=wind?Math.abs(wind.effect)<1?l('Wisselende of zwakke wind','Variable or weak wind','Wechselnder oder schwacher Wind','Vent variable ou faible'):wind.effect>0?l('Netto tegenwind','Net headwind','Netto Gegenwind','Vent de face net'):l('Netto rugwind','Net tailwind','Netto Rückenwind','Vent arrière net'):l('Geen weeranalyse beschikbaar','No weather analysis available','Keine Wetteranalyse verfügbar','Analyse météo indisponible')
  return <section className="cyclingReport">
    <div className="cyclingReportHead"><div className="cyclingReportBadge"><Bike size={25}/></div><div><h3>{l('Jouw rit in één oogopslag','Your ride at a glance','Deine Fahrt auf einen Blick','Votre sortie en un coup d’œil')}</h3><small>{l('Automatische analyse','Automatic analysis','Automatische Analyse','Analyse automatique')}</small></div></div>
    <ReportLine icon={TrendingUp} name={l('Vergelijkbare route','Comparable route','Vergleichbare Strecke','Parcours comparable')}
      value={matched==null?l('Nog geen vergelijkbare GPS-rit','No comparable GPS ride yet','Noch keine vergleichbare GPS-Fahrt','Aucune sortie GPS comparable'):signed(matched,1)+'% '+l('snelheid','speed','Geschwindigkeit','vitesse')}
      color={matched==null?undefined:matched>1?'var(--green)':matched< -1?'var(--orange)':'var(--blue)'}
      detail={c?label(c.activity.date)+(difference!=null?' · '+signed(difference)+' bpm':'')+(c.power!=null&&c.priorPower!=null?' · '+signed(c.power-c.priorPower)+' W':'') : undefined}/>
    {comparablePower&&difference!=null&&Math.abs(difference)>=3&&<p className="cyclingInsight">{difference<0?l('Lagere hartslag bij vergelijkbaar gemiddeld vermogen.','Lower heart rate at similar average power.','Niedrigerer Puls bei ähnlicher Durchschnittsleistung.','Fréquence cardiaque plus basse à puissance moyenne comparable.'):l('Hogere hartslag bij vergelijkbaar gemiddeld vermogen.','Higher heart rate at similar average power.','Höherer Puls bei ähnlicher Durchschnittsleistung.','Fréquence cardiaque plus haute à puissance moyenne comparable.')} {l('Ook omstandigheden kunnen dit verklaren.','Conditions may also explain this.','Auch die Bedingungen können das erklären.','Les conditions peuvent aussi expliquer cet écart.')}</p>}
    <ReportLine icon={Zap} name={l('Vermogensverdeling','Power distribution','Leistungsverteilung','Répartition de puissance')}
      value={p?signed(p.percent,1)+'% '+l('laatste vs. eerste derde','last vs first third','letztes vs. erstes Drittel','dernier vs premier tiers'):missing}
      detail={p?t(p.first,'W')+' → '+t(p.last,'W')+' · '+l('geen oordeel over je trainingsdoel','not a judgement of your training goal','keine Bewertung des Trainingsziels','sans jugement sur l’objectif'):undefined} color={p?'var(--violet)':undefined}/>
    <ReportLine icon={Pulse} name={l('Hartslagdrift bij gelijkmatige inspanning','Heart-rate drift at steady effort','Pulsdrift bei gleichmäßiger Leistung','Dérive cardiaque à effort stable')}
      value={d?signed(d.percent,1)+'%':l('Geen geschikte 20 min gevonden','No suitable 20 min found','Keine geeigneten 20 min gefunden','Aucune période de 20 min adaptée')}
      detail={d?dur(d.start)+' – '+dur(d.end)+' · '+t(d.first.power,'W')+' → '+t(d.second.power,'W')+' · '+t(d.first.hr,'bpm')+' → '+t(d.second.hr,'bpm'):l('Vereist 20 min zonder gaten met stabiel vermogen en hartslagmetingen.','Requires 20 continuous min of steady power and heart-rate readings.','Benötigt 20 min ohne Lücken mit stabiler Leistung und Pulsmessung.','Nécessite 20 min continues de puissance stable et de mesures cardiaques.')}
      color={d?d.percent>5?'var(--orange)':'var(--blue)':undefined}/>
    <ReportLine icon={Flag} name={l('Beste 20-minutenvermogen','Best 20-minute power','Beste 20-Minuten-Leistung','Meilleure puissance sur 20 min')}
      value={ridePeak==null?missing:t(ridePeak,'W')+(isRecord?' · '+l('Beste in recente ritten','Best in recent rides','Beste in jüngsten Fahrten','Meilleure des sorties récentes'):'')}
      detail={previousPeak!=null?l('Eerder beste','Previous best','Früherer Bestwert','Meilleur précédent')+' '+t(previousPeak,'W')+' · '+r.peakCount+' '+l('rit(ten) met 20 min','ride(s) with 20 min','Fahrt(en) mit 20 min','sortie(s) avec 20 min'):ridePeak!=null?l('Nog geen vergelijkbaar 20-minutenvermogen.','No previous 20-minute power to compare.','Noch keine vergleichbare 20-Minuten-Leistung.','Aucune puissance sur 20 min à comparer.'):undefined}
      color={ridePeak!=null?(isRecord?'var(--green)':'var(--blue)'):undefined}/>
    <ReportLine icon={Wind} name={l('Wind onderweg','Wind on route','Wind unterwegs','Vent sur le parcours')} value={windLabel}
      detail={wind?t(wind.head,'%',0)+' '+l('tegenwind','headwind','Gegenwind','vent de face')+' · '+t(wind.tail,'%',0)+' '+l('rugwind','tailwind','Rückenwind','vent arrière')+' · '+l('geschat, zie Weer onderweg','estimated, see weather','geschätzt, siehe Wetter','estimé, voir météo'):a.weather?l('Windrichting of GPS ontbreekt.','Wind direction or GPS missing.','Windrichtung oder GPS fehlt.','Direction du vent ou GPS manquant.'):l('Zie Weer onderweg voor beschikbare weerdata.','See weather for available data.','Siehe Wetter für verfügbare Daten.','Voir météo pour les données disponibles.')}
      color={wind?'var(--blue)':undefined}/>
    {isHeavy(data,a)&&<ReportLine icon={Heart} name={l('Herstel na de rit','Recovery after the ride','Erholung nach der Fahrt','Récupération après la sortie')}
      value={rec.status==='seen'?l('HRV en rusthartslag weer in je bereik','HRV and resting pulse back in range','HRV und Ruhepuls wieder im Bereich','VFC et pouls au repos de retour dans la plage'):rec.status==='pending'?l('Wachten op nachtmetingen','Waiting for overnight measurements','Warten auf Nachtmessungen','En attente des mesures nocturnes'):rec.status==='interrupted'?l('Volgende training onderbreekt vergelijking','Next workout interrupts comparison','Nächstes Training unterbricht Vergleich','Séance suivante interrompt la comparaison'):rec.status==='expired'?l('Geen bevestiging binnen 7 dagen','No confirmation within 7 days','Keine Bestätigung binnen 7 Tagen','Pas de confirmation en 7 jours'):l('Persoonlijke referentie ontbreekt','Personal baseline missing','Persönliche Referenz fehlt','Référence personnelle manquante')}
      detail={rec.status==='seen'?label(rec.last.date):a.batteryChange!=null?'Body Battery '+signed(a.batteryChange)+' pt':undefined}
      color={rec.status==='seen'?'var(--green)':undefined}/>}
    <div className="cyclingReportFoot"><small>{l('Gebaseerd op beschikbare meetpunten en maximaal 30 eerdere ritten. Vermogen en hartslag zijn schattingen uit de opgeslagen meetpunten; weg, wind en trainingsdoel beïnvloeden de uitkomst.','Based on available samples and up to 30 previous rides. Power and heart rate are estimates from stored samples; road, wind and workout goal influence results.','Aus verfügbaren Messpunkten und bis zu 30 früheren Fahrten. Leistung und Puls sind Schätzungen aus gespeicherten Messpunkten; Strecke, Wind und Trainingsziel beeinflussen das Ergebnis.','Basé sur les mesures et au maximum 30 sorties précédentes. Puissance et FC estimées à partir des points stockés ; route, vent et objectif influencent les résultats.')}</small></div>
  </section>
}
