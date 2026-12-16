'use client';
import {useEffect,useState} from 'react';
type InstallEvent = Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
export default function InstallHelp(){
 const [prompt,P]=useState<InstallEvent|null>(null),[installed,I]=useState(false),[message,M]=useState('');
 useEffect(()=>{const media=window.matchMedia('(display-mode: standalone)');const check=()=>I(media.matches||Boolean((navigator as Navigator & {standalone?:boolean}).standalone));check();const capture=(e:Event)=>{e.preventDefault();P(e as InstallEvent);};const done=()=>{I(true);P(null);};window.addEventListener('beforeinstallprompt',capture);window.addEventListener('appinstalled',done);media.addEventListener('change',check);return()=>{window.removeEventListener('beforeinstallprompt',capture);window.removeEventListener('appinstalled',done);media.removeEventListener('change',check);};},[]);
 if(installed)return null;
 return <aside className="shell install-help"><details><summary>Install IES Tracker on your device</summary><p>iPhone: open in Safari, tap Share, then Add to Home Screen. Android: open in Chrome and choose Install app or Add to Home screen from the menu. On desktop, use the browser install option if available.</p>{prompt&&<button type="button" className="gold-button" onClick={async()=>{try{await prompt.prompt();const choice=await prompt.userChoice;M(choice.outcome==='accepted'?'Installation accepted.':'Installation dismissed.');}catch{M('Use your browser menu to install.');}finally{P(null);}}}>Install app</button>}<p>Internet access and sign-in are required. Phone installation requires the hosted HTTPS address.</p>{message&&<p role="status">{message}</p>}</details></aside>;
}
