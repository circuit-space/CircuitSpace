import { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import type { Project } from '../types';
import type { Flight } from '../rocket/sim';
import { Steady, useSharpness } from './Steady';
import { FlightScene } from './Flight';

/** The launch field from the app, playing on its own on the home page. */
export default function LaunchScene({ project, flight, live, onDrawn }: { project: Project; flight: Flight; live: boolean; onDrawn: () => void }) {
  const [dpr, setDpr] = useSharpness();
  return (
    <Canvas shadows="soft" frameloop={live ? 'always' : 'never'} dpr={dpr} camera={{ fov: 40, near: 0.04, far: 4000 }} gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.02; onDrawn(); }} aria-hidden="true">
      <Steady setDpr={setDpr} />
      <Suspense fallback={null}><FlightScene project={project} flight={flight} show /></Suspense>
    </Canvas>
  );
}
