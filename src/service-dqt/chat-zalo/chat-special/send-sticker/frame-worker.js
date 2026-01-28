import { workerData, parentPort } from 'worker_threads';
import sharp from 'sharp';
import path from 'path';

async function processFrames() {
    const { startFrame, endFrame, size, totalFrames, framesDir, imageBuffer, circleMask } = workerData;

    try {
        for (let i = startFrame; i < endFrame; i++) {
            const frameFile = path.join(framesDir, `frame_${String(i).padStart(3, '0')}.png`);
            
            // Tính toán góc xoay
            const angle = (i * 360) / totalFrames;
            
            // Tạo frame với background trong suốt để tránh dính frame
            await sharp({
                create: {
                    width: size,
                    height: size,
                    channels: 4,
                    background: { r: 0, g: 0, b: 0, alpha: 0 }
                }
            })
            .composite([{
                input: imageBuffer,
                blend: 'over'
            }])
            .rotate(angle, { 
                background: { r: 0, g: 0, b: 0, alpha: 0 }
            })
            .resize(size, size, {
                fit: 'cover',
                position: 'center'
            })
            .composite([{
                input: circleMask,
                blend: 'dest-in'
            }])
            .png()
            .toFile(frameFile);
        }
        parentPort.postMessage('done');
    } catch (error) {
        console.error('Worker error:', error);
        throw error;
    }
}

processFrames().catch(error => {
    console.error('Worker error:', error);
    process.exit(1);
}); 