import './globals.css';
export const metadata = {
  title: 'IqraVerse | Prepare with purpose',
  description: 'NSCT-first independent exam preparation and learning.',
};
export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
