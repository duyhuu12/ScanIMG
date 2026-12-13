import { AppShell } from "@/components/AppShell";
import { Footer } from "@/components/Footer";

export default function HomePage() {
  return (
    <div className="min-h-[100dvh] flex flex-col">
      <div className="flex-1">
        <AppShell />
      </div>
      <Footer />
    </div>
  );
}
