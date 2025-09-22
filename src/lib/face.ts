import {
  FaceLandmarker,
  FilesetResolver,
  type FaceLandmarkerResult,
} from "@mediapipe/tasks-vision";

let landmarker: FaceLandmarker | null = null;

export const ensureFaceLandmarker = async () => {
  if (landmarker) return landmarker;

  const filesetResolver = await FilesetResolver.forVisionTasks(
    // Use CDN-hosted Wasm files
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
  );

  landmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-tasks/face_landmarker/face_landmarker.task",
    },
    numFaces: 1,
    runningMode: "IMAGE",
    outputFaceBlendshapes: false,
    outputFacialTransformationMatrixes: false,
  });

  return landmarker;
};

export type Point = { x: number; y: number };

export interface ROIs {
  forehead: Point[];
  leftCheek: Point[];
  rightCheek: Point[];
}

// Compute cheek/forehead polygons from landmarks (normalized [0,1])
export const computeROIs = (landmarks: Point[], width: number, height: number): ROIs => {
  // Helper to scale
  const S = (i: number) => ({
    x: landmarks[i].x * width,
    y: landmarks[i].y * height,
  });

  // Use landmark indices similar to MediaPipe Face Mesh
  // Cheek anchors around: 93/132 (right/left cheek centers), jaw and eye corners to shape polygons
  const leftCheekCenter = S(132);
  const rightCheekCenter = S(93);
  const leftEyeOuter = S(33);
  const leftJaw = S(234);
  const leftMouth = S(57);
  const rightEyeOuter = S(263);
  const rightJaw = S(454);
  const rightMouth = S(287);
  const foreheadTop = S(10); // near forehead
  const browLeft = S(105);
  const browRight = S(334);

  // Build simple convex polygons around anchors
  const pad = (p: Point, dx = 0, dy = 0): Point => ({ x: p.x + dx, y: p.y + dy });

  const leftCheek: Point[] = [
    pad(leftJaw, 8, -8),
    pad(leftMouth, 8, -4),
    pad(leftCheekCenter, 0, -10),
    pad(leftEyeOuter, 12, 8),
  ];

  const rightCheek: Point[] = [
    pad(rightJaw, -8, -8),
    pad(rightMouth, -8, -4),
    pad(rightCheekCenter, 0, -10),
    pad(rightEyeOuter, -12, 8),
  ];

  const forehead: Point[] = [
    pad(browLeft, -10, -20),
    pad(foreheadTop, 0, -20),
    pad(browRight, 10, -20),
    pad(browRight, 10, -5),
    pad(browLeft, -10, -5),
  ];

  return { forehead, leftCheek, rightCheek };
};

export const detectLandmarksOnCanvas = async (
  canvas: HTMLCanvasElement
): Promise<FaceLandmarkerResult | null> => {
  const lm = await ensureFaceLandmarker();
  return lm.detect(canvas);
};

// Point-in-polygon (ray casting)
export const isInside = (pt: Point, poly: Point[]): boolean => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x,
      yi = poly[i].y;
    const xj = poly[j].x,
      yj = poly[j].y;
    const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
};
