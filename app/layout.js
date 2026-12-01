import "./globals.css";

export const metadata = {
  title: "Worklog",
  description: "What I’m working on, what I finished, and my standup, ready to copy.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link rel="stylesheet" href="https://api.fontshare.com/v2/css?f[]=chillax@500,600&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}
