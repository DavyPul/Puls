export const languages={nl:'Nederlands',en:'English',de:'Deutsch',fr:'Français'}
export type Language=keyof typeof languages
export function selected():Language{
  try {
    const key=localStorage.getItem('puls.language')
    if(key&&Object.hasOwn(languages,key))return key as Language
  }catch{}
  return 'nl'
}
const regions={nl:'nl-BE',fr:'fr-BE',en:'en-GB',de:'de-DE'} as const
// Live bindings: every module sees a new language without reloading the page.
export let lang:Language=selected()
export let locale:string=regions[lang]
export function setLanguage(next:Language){
  if(next===lang)return false
  lang=next
  locale=regions[next]
  try{localStorage.setItem('puls.language',next)}catch{}
  return true
}
