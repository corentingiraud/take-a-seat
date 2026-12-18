import "./global.css";
import { Metadata } from "next";
import clsx from "clsx";
import { PublicEnvScript } from "next-runtime-env";
import { NuqsAdapter } from "nuqs/adapters/next/app";

import moment from "@/lib/moment";
import { siteConfig } from "@/config/site";
import { fontSans } from "@/config/fonts";
import { Navbar } from "@/components/navbars/navbar";
import { AuthProvider } from "@/contexts/auth-context";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/providers/theme-provider";
import { ConfirmDialogProvider } from "@/contexts/confirm-dialog-context";
import { QueryProvider } from "@/providers/query-provider";

export const metadata: Metadata = {
  title: {
    default: siteConfig.name,
    template: `%s - ${siteConfig.name}`,
  },
  description: siteConfig.description,
  icons: {
    icon: "/favicon.ico",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html suppressHydrationWarning lang="fr">
      <head>
        <PublicEnvScript />
      </head>
      <body
        className={clsx(
          "min-h-screen bg-background font-sans antialiased",
          fontSans.variable,
        )}
      >
        <NuqsAdapter>
          <QueryProvider>
            <ThemeProvider enableSystem attribute="class" defaultTheme="dark">
              <AuthProvider>
                <ConfirmDialogProvider>
                  <div className="flex min-h-screen flex-col">
                    <Navbar />
                    <main className="container mx-auto max-w-7xl pt-8 md:pt-16 px-4 flex-grow">
                      {children}
                    </main>
                    <footer className="w-full flex items-center justify-center py-3">
                      <div className="flex items-center gap-1 text-current">
                        <a
                          className="text-default-600 underline-offset-4 hover:underline"
                          href={siteConfig.websiteUrl}
                        >
                          © {siteConfig.name} - {moment().format("YYYY")}
                        </a>
                      </div>
                    </footer>
                  </div>
                  <Toaster closeButton richColors />
                </ConfirmDialogProvider>
              </AuthProvider>
            </ThemeProvider>
          </QueryProvider>
        </NuqsAdapter>
      </body>
    </html>
  );
}
