"use client";

import { useEffect, useState, useRef } from 'react';
import { Lab, classifyUndertone, hexToLab, makeSkinMaskYCbCr, grayWorldWhiteBalance } from '@/lib/color';
import { Shade, MatchResult, loadShades, matchShades, getBrands } from '@/lib/shades';
import { detectLandmarksOnCanvas, computeROIs, isInside, type Point } from '@/lib/face';

// Basic styles
const styles = {
  container: {
    maxWidth: '800px',
    margin: '0 auto',
    padding: '20px',
    fontFamily: 'system-ui, -apple-system, sans-serif',
  },
  header: {
    textAlign: 'center' as const,
    marginBottom: '30px',
  },
  section: {
    marginBottom: '30px',
  },
  fileInput: {
    display: 'block',
    width: '100%',
    padding: '10px',
    marginBottom: '20px',
    border: '1px solid #ccc',
    borderRadius: '4px',
  },
  brandFilter: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: '10px',
    marginBottom: '20px',
  },
  checkbox: {
    marginRight: '5px',
  },
  resultCard: {
    display: 'flex',
    alignItems: 'center',
    padding: '15px',
    marginBottom: '10px',
    borderRadius: '8px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
  },
  colorSwatch: {
    width: '50px',
    height: '50px',
    borderRadius: '50%',
    marginRight: '15px',
    border: '1px solid #ddd',
  },
  resultInfo: {
    flex: 1,
  },
  confidence: {
    display: 'inline-block',
    padding: '3px 8px',
    borderRadius: '12px',
    fontSize: '14px',
    fontWeight: 'bold' as const,
  },
  undertoneTag: {
    display: 'inline-block',
    padding: '3px 8px',
    borderRadius: '12px',
    fontSize: '14px',
    marginRight: '8px',
    backgroundColor: '#f0f0f0',
  },
  canvas: {
    display: 'none',
  },
  video: {
    width: '100%',
    maxHeight: '300px',
    borderRadius: '8px',
    marginBottom: '15px',
    objectFit: 'cover' as const,
  },
  cameraControls: {
    display: 'flex',
    gap: '10px',
    marginBottom: '20px',
  },
  button: {
    padding: '10px 15px',
    backgroundColor: '#0070f3',
    color: 'white',
    border: 'none',
    borderRadius: '4px',
    cursor: 'pointer',
    fontWeight: 'bold' as const,
  },
  secondaryButton: {
    padding: '10px 15px',
    backgroundColor: '#f0f0f0',
    color: '#333',
    border: '1px solid #ddd',
    borderRadius: '4px',
    cursor: 'pointer',
  },
  instructions: {
    backgroundColor: '#f8f9fa',
    padding: '15px',
    borderRadius: '8px',
    marginBottom: '20px',
  },
  loadingMessage: {
    textAlign: 'center' as const,
    padding: '20px',
    backgroundColor: '#f8f9fa',
    borderRadius: '8px',
  },
  errorMessage: {
    backgroundColor: '#fff3f3',
    color: '#d32f2f',
    padding: '10px',
    borderRadius: '4px',
    marginBottom: '20px',
  },
  warningMessage: {
    backgroundColor: '#fff8e1',
    color: '#f57c00',
    padding: '10px',
    borderRadius: '4px',
    marginBottom: '20px',
  }
};

// Helper function to get confidence background color
const getConfidenceColor = (confidence: number): string => {
  if (confidence >= 0.8) return '#e6f7e6'; // Good match (green)
  if (confidence >= 0.6) return '#fff8e6'; // Decent match (yellow)
  return '#fff3f3'; // Poor match (red)
};

// Helper function to get undertone background color
const getUndertoneColor = (undertone: string): string => {
  switch (undertone) {
    case 'cool': return '#e6f0ff';
    case 'warm': return '#fff0e6';
    case 'olive': return '#e6ffe6';
    case 'neutral': return '#f0f0f0';
    default: return '#f0f0f0';
  }
};

// Helper function to get median value from array of numbers
const getMedian = (values: number[]): number => {
  if (values.length === 0) return 0;
  if (values.length === 1) return values[0];
  
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  
  if (sorted.length % 2 === 0) {
    return (sorted[middle - 1] + sorted[middle]) / 2;
  }
  
  return sorted[middle];
};

// Helper function to convert RGB to hex
const rgbToHex = (r: number, g: number, b: number): string => {
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
};

export default function Page() {
  // State management
  const [shades, setShades] = useState<Shade[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [userLab, setUserLab] = useState<Lab | null>(null);
  const [undertone, setUndertone] = useState<string | null>(null);
  const [matchResults, setMatchResults] = useState<MatchResult[]>([]);
  const [undertoneOverride, setUndertoneOverride] = useState<'auto' | 'cool' | 'neutral' | 'warm' | 'olive'>('auto');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  
  // Camera-related state
  const [useCamera, setUseCamera] = useState<boolean>(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Load shades on mount
  useEffect(() => {
    const fetchShades = async () => {
      try {
        const loadedShades = await loadShades();
        setShades(loadedShades);
        
        const brandList = getBrands(loadedShades);
        setBrands(brandList);
        setSelectedBrands(brandList); // Select all brands by default
      } catch (error) {
        setErrorMessage('Failed to load foundation shades. Please refresh the page.');
        console.error('Error loading shades:', error);
      }
    };
    
    fetchShades();
  }, []);

  // Clean up camera stream on unmount
  useEffect(() => {
    return () => {
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, [stream]);

  // Start camera stream
  const startCamera = async () => {
    try {
      setErrorMessage(null);
      setWarningMessage(null);
      setImagePreview(null);
      
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 }
        }
      });
      
      setStream(mediaStream);
      setUseCamera(true);
      
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
    } catch (error) {
      setErrorMessage('Could not access camera. Please check permissions or try a different browser.');
      console.error('Camera access error:', error);
    }
  };

  // Capture frame from video
  const captureFrame = () => {
    if (!videoRef.current || !stream) {
      setErrorMessage('Camera not ready. Please try again.');
      return;
    }
    
    // Reset previous results
    setUserLab(null);
    setUndertone(null);
    setMatchResults([]);
    setErrorMessage(null);
    setWarningMessage(null);
    setIsProcessing(true);
    
    try {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      
      if (!canvas) {
        setErrorMessage('Canvas not available. Please refresh the page.');
        setIsProcessing(false);
        return;
      }
      
      // Set canvas dimensions
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      
      // Draw video frame to canvas
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setErrorMessage('Canvas context not available. Please refresh the page.');
        setIsProcessing(false);
        return;
      }
      
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      
      // Create image preview from canvas
      const imageUrl = canvas.toDataURL('image/jpeg');
      setImagePreview(imageUrl);
      
      // Process the captured frame
      processCanvasImage(ctx, canvas.width, canvas.height);
    } catch (error) {
      setErrorMessage('An error occurred while capturing image.');
      setIsProcessing(false);
      console.error('Frame capture error:', error);
    }
  };

  // Stop camera stream
  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
    }
    
    setStream(null);
    setUseCamera(false);
    
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  // Handle file upload
  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    
    // Reset previous results
    setUserLab(null);
    setUndertone(null);
    setMatchResults([]);
    setErrorMessage(null);
    setWarningMessage(null);
    setIsProcessing(true);
    
    // Stop camera if active
    if (useCamera) {
      stopCamera();
    }
    
    try {
      // Create image preview
      const imageUrl = URL.createObjectURL(file);
      setImagePreview(imageUrl);
      
      // Load image
      const img = new Image();
      img.src = imageUrl;
      
      img.onload = () => {
        processImage(img);
        URL.revokeObjectURL(imageUrl); // Clean up
      };
      
      img.onerror = () => {
        setErrorMessage('Failed to load image. Please try a different file.');
        setIsProcessing(false);
        URL.revokeObjectURL(imageUrl);
      };
    } catch (error) {
      setErrorMessage('An error occurred while processing the image.');
      setIsProcessing(false);
      console.error('Error processing image:', error);
    }
  };

  // Process the uploaded image
  const processImage = (img: HTMLImageElement) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      setErrorMessage('Canvas not available. Please refresh the page.');
      setIsProcessing(false);
      return;
    }
    
    // Set canvas dimensions
    const maxDimension = 800; // Limit size for performance
    let width = img.width;
    let height = img.height;
    
    if (width > maxDimension || height > maxDimension) {
      const ratio = Math.min(maxDimension / width, maxDimension / height);
      width = Math.floor(width * ratio);
      height = Math.floor(height * ratio);
    }
    
    canvas.width = width;
    canvas.height = height;
    
    // Draw image to canvas
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setErrorMessage('Canvas context not available. Please refresh the page.');
      setIsProcessing(false);
      return;
    }
    
    ctx.drawImage(img, 0, 0, width, height);
    
    // Process the canvas image
    processCanvasImage(ctx, width, height);
  };

  // Landmark-guided sampling with skin mask + white balance
  const sampleLabFromCanvas = async (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    canvasEl: HTMLCanvasElement
  ): Promise<Lab | null> => {
    const lmResult = await detectLandmarksOnCanvas(canvasEl);
    let mask: Uint8Array | null = null;
    let polygons: Point[][] = [];

    if (lmResult && lmResult.faceLandmarks && lmResult.faceLandmarks[0]) {
      const points = lmResult.faceLandmarks[0].map(l => ({ x: l.x, y: l.y }));
      const rois = computeROIs(points, width, height);
      polygons = [rois.forehead, rois.leftCheek, rois.rightCheek];
    } else {
      console.warn('No face landmarks detected; falling back to center ROIs');
      // Fallback: simple central rectangles approximating ROIs
      polygons = [
        [
          { x: width * 0.3, y: height * 0.18 },
          { x: width * 0.7, y: height * 0.18 },
          { x: width * 0.7, y: height * 0.3 },
          { x: width * 0.3, y: height * 0.3 },
        ],
        [
          { x: width * 0.22, y: height * 0.45 },
          { x: width * 0.38, y: height * 0.45 },
          { x: width * 0.38, y: height * 0.62 },
          { x: width * 0.22, y: height * 0.62 },
        ],
        [
          { x: width * 0.62, y: height * 0.45 },
          { x: width * 0.78, y: height * 0.45 },
          { x: width * 0.78, y: height * 0.62 },
          { x: width * 0.62, y: height * 0.62 },
        ],
      ];
    }

    const imageData = ctx.getImageData(0, 0, width, height);
    mask = makeSkinMaskYCbCr(imageData, width, height);

    // Intersect skin mask with ROI polygons
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        if (mask[idx] === 0) continue;
        const insideAny = polygons.some(poly => isInside({ x, y }, poly));
        if (!insideAny) mask[idx] = 0;
      }
    }

    // White balance on masked skin
    grayWorldWhiteBalance(imageData, mask);
    ctx.putImageData(imageData, 0, 0);

    // Sample balanced pixels within mask (subsample for speed)
    const pixels = imageData.data;
    const lVals: number[] = [];
    const aVals: number[] = [];
    const bVals: number[] = [];
    const step = Math.max(1, Math.floor(Math.min(width, height) / 200));
    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        const p = y * width + x;
        if (mask[p] !== 1) continue;
        const i = p * 4;
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];
        const hex = rgbToHex(r, g, b);
        const lab = hexToLab(hex);
        lVals.push(lab.l);
        aVals.push(lab.a);
        bVals.push(lab.b);
      }
    }

    if (lVals.length === 0) return null;
    return {
      l: getMedian(lVals),
      a: getMedian(aVals),
      b: getMedian(bVals),
    };
  };

  // Check overall image brightness
  const checkLighting = (ctx: CanvasRenderingContext2D, width: number, height: number): void => {
    try {
      // Sample a reduced set of pixels for performance
      const sampleStep = 10; // Sample every 10th pixel
      const imageData = ctx.getImageData(0, 0, width, height);
      const pixels = imageData.data;
      
      let brightnessSum = 0;
      let pixelCount = 0;
      
      for (let i = 0; i < pixels.length; i += 4 * sampleStep) {
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];
        
        // Simple brightness calculation
        const brightness = (r + g + b) / 3;
        brightnessSum += brightness;
        pixelCount++;
      }
      
      if (pixelCount > 0) {
        const avgBrightness = brightnessSum / pixelCount;
        
        if (avgBrightness < 40) {
          setWarningMessage('Image appears too dark. Results may be less accurate. Try taking a photo in better lighting.');
        } else if (avgBrightness > 220) {
          setWarningMessage('Image appears too bright. Results may be less accurate. Try taking a photo with less harsh lighting.');
        } else {
          setWarningMessage(null);
        }
      }
    } catch (error) {
      console.error('Error checking lighting:', error);
    }
  };

  // Process canvas image (common function for both uploaded images and camera captures)
  const processCanvasImage = async (ctx: CanvasRenderingContext2D, width: number, height: number) => {
    try {
      // Check lighting conditions
      checkLighting(ctx, width, height);
      
      // Sample Lab values from multiple ROIs
      const canvasEl = canvasRef.current!;
      const lab = await sampleLabFromCanvas(ctx, width, height, canvasEl);
      
      if (!lab) {
        setErrorMessage('Could not sample enough valid pixels. Try a different image with better lighting.');
        setIsProcessing(false);
        return;
      }
      
      setUserLab(lab);
      
      // Classify undertone
      const classifiedUndertone = classifyUndertone(lab);
      setUndertone(classifiedUndertone);
      
      // Match shades
      const effectiveUndertone = undertoneOverride === 'auto' ? (classifiedUndertone as any) : (undertoneOverride as any);
      const results = matchShades(lab, shades, {
        brands: selectedBrands,
        topN: 5,
        userUndertone: effectiveUndertone,
        undertonePenalty: 'medium',
      });
      
      setMatchResults(results);
    } catch (error) {
      setErrorMessage('Error calculating color values. Please try a different image.');
      console.error('Color calculation error:', error);
    }
    
    setIsProcessing(false);
  };

  // Handle brand filter changes
  const handleBrandChange = (brand: string) => {
    setSelectedBrands(prev => {
      if (prev.includes(brand)) {
        // Remove brand if already selected
        const updated = prev.filter(b => b !== brand);
        // If all brands would be deselected, keep the current one
        return updated.length ? updated : [brand];
      } else {
        // Add brand if not selected
        return [...prev, brand];
      }
    });
  };

  // Update results when brands or userLab changes
  useEffect(() => {
    if (userLab && selectedBrands.length > 0) {
      const effectiveUndertone = undertoneOverride === 'auto' ? (undertone as any) : (undertoneOverride as any);
      const results = matchShades(userLab, shades, {
        brands: selectedBrands,
        topN: 5,
        userUndertone: effectiveUndertone || undefined,
        undertonePenalty: 'medium',
      });
      setMatchResults(results);
    }
  }, [selectedBrands, userLab, shades, undertone, undertoneOverride]);

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h1>Foundation Shade Matcher</h1>
        <p>Upload a no-makeup selfie in natural light to find your perfect foundation match</p>
      </div>
      
      {errorMessage && (
        <div style={styles.errorMessage}>
          {errorMessage}
        </div>
      )}
      
      {warningMessage && (
        <div style={styles.warningMessage}>
          {warningMessage}
        </div>
      )}
      
      <div style={styles.section}>
        <div style={styles.instructions}>
          <h3>How to get the best results:</h3>
          <ul>
            <li>Take a selfie in natural daylight (no flash)</li>
            <li>Remove all makeup, especially foundation</li>
            <li>Include your face and neck in the frame</li>
            <li>Avoid harsh shadows or bright highlights</li>
          </ul>
        </div>
        
        <div style={styles.cameraControls}>
          {!useCamera ? (
            <button 
              onClick={startCamera} 
              style={styles.button}
            >
              Use Camera
            </button>
          ) : (
            <>
              <button 
                onClick={captureFrame} 
                style={styles.button}
              >
                Capture
              </button>
              <button 
                onClick={stopCamera} 
                style={styles.secondaryButton}
              >
                Stop Camera
              </button>
            </>
          )}
        </div>
        
        {useCamera && (
          <video
            ref={videoRef}
            style={styles.video}
            autoPlay
            playsInline
            muted
          />
        )}
        
        <input
          type="file"
          accept="image/*"
          capture="user"
          onChange={handleFileChange}
          style={styles.fileInput}
        />
        
        {imagePreview && (
          <div style={{ marginBottom: '20px', textAlign: 'center' as const }}>
            <img 
              src={imagePreview} 
              alt="Preview" 
              style={{ 
                maxWidth: '100%', 
                maxHeight: '300px', 
                borderRadius: '8px' 
              }} 
            />
          </div>
        )}
        
        <canvas ref={canvasRef} style={styles.canvas} />
      </div>
      
      {isProcessing && (
        <div style={styles.loadingMessage}>
          <p>Processing image...</p>
        </div>
      )}
      
      {userLab && undertone && (
        <div style={styles.section}>
          <h2>Your Skin Profile</h2>
          <div style={{ marginBottom: '15px' }}>
            <span style={{
              ...styles.undertoneTag,
              backgroundColor: getUndertoneColor(undertone)
            }}>
              {undertone.charAt(0).toUpperCase() + undertone.slice(1)} undertone
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
            <label htmlFor="ut-override"><strong>Undertone:</strong></label>
            <select
              id="ut-override"
              value={undertoneOverride}
              onChange={(e) => setUndertoneOverride(e.target.value as any)}
              style={{ padding: '6px 8px', borderRadius: 4, border: '1px solid #ccc' }}
            >
              <option value="auto">Auto (Detected: {undertone})</option>
              <option value="warm">Warm</option>
              <option value="cool">Cool</option>
              <option value="neutral">Neutral</option>
              <option value="olive">Olive</option>
            </select>
          </div>
        </div>
      )}
      
      {brands.length > 0 && (
        <div style={styles.section}>
          <h2>Brand Filter</h2>
          <div style={styles.brandFilter}>
            {brands.map(brand => (
              <label key={brand} style={{ marginRight: '15px' }}>
                <input
                  type="checkbox"
                  checked={selectedBrands.includes(brand)}
                  onChange={() => handleBrandChange(brand)}
                  style={styles.checkbox}
                />
                {brand}
              </label>
            ))}
          </div>
        </div>
      )}
      
      {matchResults.length > 0 && (
        <div style={styles.section}>
          <h2>Your Top Matches</h2>
          {matchResults.map((result, index) => (
            <div key={index} style={styles.resultCard}>
              <div 
                style={{
                  ...styles.colorSwatch,
                  backgroundColor: result.hex
                }}
              />
              <div style={styles.resultInfo}>
                <h3 style={{ margin: '0 0 5px 0' }}>
                  {result.brand} {result.range} - {result.shade}
                </h3>
                <div>
                  <span style={{
                    ...styles.undertoneTag,
                    backgroundColor: getUndertoneColor(result.undertone)
                  }}>
                    {result.undertone.charAt(0).toUpperCase() + result.undertone.slice(1)}
                  </span>
                  <span style={{ marginRight: '8px', color: '#666' }}>
                    {result.depth}
                  </span>
                </div>
              </div>
              <div style={{
                ...styles.confidence,
                backgroundColor: getConfidenceColor(result.confidence)
              }}>
                {Math.round(result.confidence * 100)}% match
              </div>
            </div>
          ))}
        </div>
      )}
      
      {userLab && matchResults.length === 0 && !isProcessing && (
        <div style={styles.section}>
          <p>No matching shades found for the selected brands. Try selecting different brands.</p>
        </div>
      )}
    </div>
  );
}
