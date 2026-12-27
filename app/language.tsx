import {useState} from 'react'
import {lang,languages,l,type Language} from './locale'
import {prepare,supported} from './i18n/on-device'
export function LanguagePicker(){
  const [value,set]=useState(lang)
  const [error,warn]=useState(false)
  const changing=value!==lang
  return <label className="control langPicker">
    {l('Taal','Language','Sprache','Langue')}
    <select aria-label={l('Taal','Language','Sprache','Langue')} value={value} disabled={changing} onChange={async e=>{
      const choice=e.target.value as Language
      try{
        localStorage.setItem('puls.language',choice)
        set(choice)
        // Core translations are always bundled. Never wait indefinitely for an optional browser language pack.
        await Promise.race([prepare(choice),new Promise(resolve=>window.setTimeout(resolve,20000))])
        location.reload()
      }catch{warn(true);set(lang)}
    }}>
      {Object.entries(languages).map(([v,n])=><option key={v} value={v}>{n}</option>)}
    </select>
    {error?<small>{l('Opslag niet beschikbaar.','Storage unavailable.','Speicher nicht verfügbar.','Stockage indisponible.')}</small>:changing?
      <small role="status">{l('Taalpakket laden','Loading language pack','Sprachpaket wird geladen','Chargement de la langue')} · {languages[value]}…</small>:supported()?
      <small>{l('Je browser kan een taalpakket downloaden voor extra uitleg.','Your browser may download a language pack for additional notes.','Dein Browser kann ein Sprachpaket für weitere Hinweise laden.','Le navigateur peut télécharger une langue pour les notes complémentaires.')}</small>:null}
  </label>
}
