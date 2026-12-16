import type { Metadata, Viewport } from 'next';
import './globals.css';
import InstallHelp from './install-help';
export const metadata: Metadata = {
 title: 'IES COD Tracker', description: 'Competitive statistics platform for IES Esports',
 manifest: '/manifest.webmanifest', icons: {icon:'/ies-192.png', apple:'/ies-192.png'},
 appleWebApp: {capable:true, title:'IES Tracker', statusBarStyle:'black-translucent'},
};
export const viewport: Viewport = {width:'device-width', initialScale:1, themeColor:'#090a0c', viewportFit:'cover'};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>) {
 return <html lang="en"><body>{children}<InstallHelp/></body></html>;
}
