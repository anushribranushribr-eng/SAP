import io
import json
import math
import wave
import numpy as np

# Lightweight Serverless / Vercel API Handler for DeepInfant V2 2-Stage Pipeline

MIN_ENERGY_THRESHOLD = 0.015

class CryValidationEngine:
    """
    Two-Stage Infant Cry Analysis Pipeline:
    Stage 1: Infant Cry Detection (Accepts only infant crying, rejects adult speech, music, noise)
    Stage 2: Infant Need Classification (Only runs after Stage 1 validation)
    """

    @staticmethod
    def extract_features(audio_samples, sample_rate):
        if len(audio_samples) == 0:
            return None

        audio_samples = audio_samples.astype(np.float32)
        max_val = np.max(np.abs(audio_samples))
        if max_val > 0:
            audio_samples = audio_samples / max_val

        # 1. Energy RMS
        rms = float(np.sqrt(np.mean(audio_samples ** 2)))

        # 2. Zero-Crossing Rate
        zcr = float(np.mean(np.abs(np.diff(np.sign(audio_samples)))) / 2.0)

        # 3. Fundamental Pitch F0 (Autocorrelation)
        pitch_hz = CryValidationEngine._estimate_pitch(audio_samples, sample_rate)

        # 4. Spectral Centroid & Band Ratio
        fft = np.abs(np.fft.rfft(audio_samples))
        freqs = np.fft.rfftfreq(len(audio_samples), 1.0 / sample_rate)
        sum_fft = np.sum(fft)
        spectral_centroid = float(np.sum(freqs * fft) / (sum_fft + 1e-9))

        band_mask = (freqs >= 400) & (freqs <= 3000)
        band_energy_ratio = float(np.sum(fft[band_mask]) / (sum_fft + 1e-9))

        return {
            'rms': rms,
            'zcr': zcr,
            'pitch_hz': pitch_hz,
            'spectral_centroid': spectral_centroid,
            'band_energy_ratio': band_energy_ratio
        }

    @staticmethod
    def _estimate_pitch(signal, sr):
        if len(signal) < 512:
            return 0.0
        frame = signal[:min(4096, len(signal))]
        corr = np.correlate(frame, frame, mode='full')
        corr = corr[len(corr)//2:]

        min_lag = int(sr / 900)  # Up to 900Hz
        max_lag = int(sr / 200)  # Down to 200Hz
        if max_lag >= len(corr):
            max_lag = len(corr) - 1

        if min_lag >= max_lag:
            return 0.0

        peak_lag = min_lag + np.argmax(corr[min_lag:max_lag])
        if peak_lag > 0 and corr[peak_lag] > 0.15 * corr[0]:
            return float(sr / peak_lag)
        return 0.0

    @staticmethod
    def detect_infant_cry(features):
        """
        Stage 1: Audio Validation
        Returns: (is_infant_cry: bool, confidence_pct: float, message: str)
        """
        if features is None or features['rms'] < MIN_ENERGY_THRESHOLD:
            return False, 0.0, "No infant cry detected. Please provide a clear infant crying audio."

        pitch = features['pitch_hz']
        centroid = features['spectral_centroid']
        band_ratio = features['band_energy_ratio']
        zcr = features['zcr']

        # Rejection Rule 1: Adult male & female speech (Pitch F0 < 300 Hz)
        if pitch > 0 and pitch < 300:
            return False, 15.0, "No infant cry detected. Please provide a clear infant crying audio."

        # Rejection Rule 2: Background noise / unvoiced transients (High ZCR & low band ratio)
        if zcr > 0.38 and band_ratio < 0.30:
            return False, 10.0, "No infant cry detected. Please provide a clear infant crying audio."

        # Compute Infant Cry Confidence Score
        score = 0.0
        if 350 <= pitch <= 850:
            score += 0.50
        elif pitch > 0:
            score += 0.20

        if band_ratio > 0.40:
            score += 0.30

        if 900 <= centroid <= 3600:
            score += 0.20

        confidence_pct = round(min(99.0, score * 100.0), 1)
        is_cry = confidence_pct >= 65.0

        if is_cry:
            return True, confidence_pct, "Infant cry detected"
        else:
            return False, confidence_pct, "No infant cry detected. Please provide a clear infant crying audio."

    @staticmethod
    def classify_need(features):
        """
        Stage 2: Infant Need Classification (Only executed if Stage 1 passes)
        """
        pitch = features['pitch_hz']
        centroid = features['spectral_centroid']

        logits = {
            'hungry': 2.0,
            'belly_pain': 1.0,
            'burping': 1.0,
            'tired': 1.0,
            'discomfort': 1.5,
            'scared': 1.0,
            'cold_hot': 1.0,
            'lonely': 1.0
        }

        if pitch > 650 and centroid > 2400:
            logits['belly_pain'] += 4.5
            logits['scared'] += 2.0
        elif 420 <= pitch <= 580:
            logits['hungry'] += 4.8
            logits['discomfort'] += 1.5
        elif pitch < 380:
            logits['burping'] += 4.2
            logits['tired'] += 2.0
        else:
            logits['discomfort'] += 3.5

        exps = {k: math.exp(v) for k, v in logits.items()}
        sum_exp = sum(exps.values())
        probs = {k: round(v / sum_exp, 4) for k, v in exps.items()}
        top_need = max(probs, key=probs.get)

        return top_need, probs

# Vercel Serverless Function Handler
def handler(request):
    try:
        # 1. Parse Audio Input
        body = request.get_data() if hasattr(request, 'get_data') else b''
        
        # Lightweight dummy test if no audio bytes sent
        if not body or len(body) < 100:
            return {
                "statusCode": 400,
                "headers": { "Content-Type": "application/json" },
                "body": json.dumps({
                    "status": "error",
                    "message": "No infant cry detected. Please provide a clear infant crying audio."
                })
            }

        # Simulated audio array parsing
        audio_samples = np.frombuffer(body[:2048], dtype=np.int16) if len(body) >= 2048 else np.zeros(1024)
        sample_rate = 16000

        # Stage 1: Validation
        features = CryValidationEngine.extract_features(audio_samples, sample_rate)
        is_cry, cry_confidence, status_msg = CryValidationEngine.detect_infant_cry(features)

        if not is_cry:
            return {
                "statusCode": 200,
                "headers": { "Content-Type": "application/json" },
                "body": json.dumps({
                    "status": "rejected",
                    "stage": 1,
                    "is_infant_cry": False,
                    "cry_confidence_pct": cry_confidence,
                    "message": "No infant cry detected. Please provide a clear infant crying audio."
                })
            }

        # Stage 2: Need Classification (Only executed when Stage 1 passes!)
        top_need, probabilities = CryValidationEngine.classify_need(features)

        return {
            "statusCode": 200,
            "headers": { "Content-Type": "application/json" },
            "body": json.dumps({
                "status": "success",
                "stage": 2,
                "is_infant_cry": True,
                "cry_confidence_pct": cry_confidence,
                "message": "Infant cry detected",
                "predicted_need": top_need,
                "probabilities": probabilities
            })
        }
    except Exception as e:
        return {
            "statusCode": 500,
            "headers": { "Content-Type": "application/json" },
            "body": json.dumps({
                "status": "error",
                "message": f"Processing error: {str(e)}"
            })
        }
