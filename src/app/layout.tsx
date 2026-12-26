import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rovaware Mail Sender — Bulk Email Sender",
  description:
    "Upload your email list, write your message and send it to everyone in just a few clicks. Sends individual emails through your configured sender.",
  icons: {
    icon: "/rovaware-mark.png",
    apple: "/rovaware-mark.png",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=DM+Sans:wght@400;500;700&display=swap"
        />
      </head>
      <body className="bg-white text-ink antialiased">{children}</body>
    </html>
  );
}