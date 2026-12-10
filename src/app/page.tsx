import AssistantDock from '@/components/assistant/AssistantDock';
import { ComingSoonProvider } from '@/components/hero/ComingSoon';
import Header from '@/components/hero/Header';
import HeroCopy from '@/components/hero/HeroCopy';
import HeroScene from '@/components/hero/HeroScene';
import TechStrip from '@/components/hero/TechStrip';
import LoadingScreen from '@/components/loading/LoadingScreen';
import About from '@/components/sections/About';
import Experience from '@/components/sections/Experience';
import Footer from '@/components/sections/Footer';
import HorizonCanvas from '@/components/sections/HorizonCanvas';
import Projects from '@/components/sections/Projects';
import Skills from '@/components/sections/Skills';
import SkyCanvas from '@/components/sections/SkyCanvas';
import StructuredData from '@/components/StructuredData';
import styles from './page.module.css';

export default function Home() {
  return (
    // covers the page until its first screen is ready: the hero's code, images and 3D scene
    <LoadingScreen>
      <ComingSoonProvider>
        <StructuredData />
        {/* the page's one sky, behind the hero and every section */}
        <SkyCanvas />
        <main>
          {/* Header, copy and strip are Server Components passed into the client-side scene */}
          <HeroScene header={<Header />} copy={<HeroCopy />} strip={<TechStrip />} />
          <div className={styles.below}>
            <About />
            <Projects />
            <Skills />
            <Experience />
          </div>
        </main>
        <Footer horizon={<HorizonCanvas />} />
        {/* Averon AI: a launcher in the corner; its 3D character and AI engine load only on demand */}
        <AssistantDock />
      </ComingSoonProvider>
    </LoadingScreen>
  );
}
