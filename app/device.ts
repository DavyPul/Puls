// Legacy record type for reading existing backups and synced activities.
export type Charge = {percent:number; at:number; source:'FIT'|'Garmin'|'Bluetooth'}
export const clockTime=(ms:number)=>new Date(ms).toLocaleTimeString('nl-BE',{hour:'2-digit',minute:'2-digit'})
