/**
 * Sticker Processing Module
 * Enhanced with Sharp optimization and FFmpeg fallback
 * Credits: THONPT SUB - Enhanced sticker processing
 * Original: NQD_share_mod-1
 */

import ffmpeg from 'fluent-ffmpeg';
import path from "path";
import { tempDir } from "../../../../utils/io-json.js";
import { getVideoMetadata } from "../../../../api-zalo/utils.js";
import { checkExstentionFileRemote, deleteFile, downloadFile, execAsync } from "../../../../utils/util.js";
import fs from 'fs';
import sharp from 'sharp';
import { sendMessageWarningRequest } from '../../chat-style/chat-style.js';
import { Worker } from 'worker_threads';
import os from 'os';
import { trackStickerCreation } from "../../../../web-service/web-server.js";
import { fileURLToPath } from 'url';
import { dirname } from 'path';
const DEFAULT_MAX_STICKER_SIZE = 512;

function normalizeMaxSize(value) {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
        throw new Error('max sticker size must be a positive number');
    }

    return Math.min(Math.floor(numericValue), 1024);
}

function buildWebpFilterChain(maxSize = DEFAULT_MAX_STICKER_SIZE) {
    const safeSize = normalizeMaxSize(maxSize);
    const scaleFilter = "scale='if(gt(iw,ih),min(" + safeSize + ",iw),-2)':'if(gt(iw,ih),-2,min(" + safeSize + ",ih))':force_original_aspect_ratio=decrease:flags=fast_bilinear";
    const padFilter = "pad=ceil(iw/2)*2:ceil(ih/2)*2:(ow-iw)/2:(oh-ih)/2:color=0x00000000";
    return `${scaleFilter},${padFilter}`;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export async function createCircleWebp(api, message, imageUrl, idImage) {
    const ext = await checkExstentionFileRemote(imageUrl);
    const downloadedImage = path.join(tempDir, `original_${idImage}.${ext}`);
    const framesDir = path.join(tempDir, `frames_${idImage}`);
    const outputWebp = path.join(tempDir, `circle_${idImage}.webp`);
    try {
        await downloadFile(imageUrl, downloadedImage);

        const size = 512;
        const totalFrames = 160;
        const numWorkers = Math.min(os.cpus().length, totalFrames);
        const framesPerWorker = Math.ceil(totalFrames / numWorkers);

        const resizedImageBuffer = await sharp(downloadedImage)
            .resize(size, size, {
                fit: 'cover',
                position: 'center'
            })
            .toBuffer();

        if (!fs.existsSync(framesDir)) {
            await fs.promises.mkdir(framesDir, { recursive: true });
        }

        const circleMask = Buffer.from(`
    <svg width="${size}" height="${size}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="white"/>
    </svg>
`);

        const workers = [];
        const workerPath = path.join(__dirname, 'frame-worker.js');
        
        for (let i = 0; i < numWorkers; i++) {
            const startFrame = i * framesPerWorker;
            const endFrame = Math.min(startFrame + framesPerWorker, totalFrames);

            const worker = new Worker(workerPath, {
                workerData: {
                    startFrame,
                    endFrame,
                    size,
                    totalFrames,
                    framesDir,
                    imageBuffer: resizedImageBuffer,
                    circleMask
                }
            });

            workers.push(new Promise((resolve, reject) => {
                worker.on('message', resolve);
                worker.on('error', reject);
                worker.on('exit', (code) => {
                    if (code !== 0) {
                        reject(new Error(`Worker stopped with exit code ${code}`));
                    }
                });
            }));
        }

        await Promise.all(workers);

        const framePattern = path.join(framesDir, 'frame_%03d.png');
        await convertToWebpMulti(framePattern, outputWebp);

        const [linkUploadZalo, stickerData] = await Promise.all([
            api.uploadAttachment([outputWebp], message.threadId, message.type),
            getVideoMetadata(outputWebp)
        ]);

        const finalUrl = linkUploadZalo[0].fileUrl || linkUploadZalo[0].normalUrl;
        
        return {
            path: outputWebp,
            url: finalUrl,
            stickerData: stickerData
        };

    } catch (error) {
        console.error("Lỗi khi tạo Webp:", error);
        throw error;
    } finally {
        await deleteFile(downloadedImage);
        await fs.promises.rm(framesDir, { recursive: true, force: true });
        await deleteFile(outputWebp);
    }
}

export async function convertToWebpMulti(inputPath, outputPath) {
    await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .inputOptions([
                '-framerate', '20',
                '-loop', '1'
            ])
            .outputOptions([
                '-vf', 'scale=512:512:force_original_aspect_ratio=decrease:flags=fast_bilinear,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000',
                '-c:v', 'libwebp',
                '-lossless', '0',
                '-compression_level', '1',
                '-q:v', '50',
                '-loop', '0',
                '-preset', 'default',
                '-cpu-used', '5',
                '-deadline', 'realtime',
                '-threads', 'auto',
                '-vsync', '0',
                '-t', '8',
                '-pix_fmt', 'yuv420p',
                '-an',
                '-fps_mode', 'cfr',
                '-avoid_negative_ts', 'make_zero',
                '-fflags', '+genpts'
            ])
            .save(outputPath)
            .on('end', () => {
                resolve(true);
            })
            .on('error', (err) => {
                console.error('Lỗi khi chuyển đổi sang WebP:', err.message);
                reject(err instanceof Error ? err : new Error(String(err)));
            });
    });
}

export async function createImageWebp(api, message, imageUrl, idImage) {
    const ext = await checkExstentionFileRemote(imageUrl);
    const downloadedImage = path.join(tempDir, `original_${idImage}.${ext}`);
    const outputWebp = path.join(tempDir, `circle_${idImage}.webp`);
    try {
        await downloadFile(imageUrl, downloadedImage);
        
        // Kiểm tra file có hợp lệ không
        const fileStats = await fs.promises.stat(downloadedImage);
        if (fileStats.size === 0) {
            throw new Error("File tải về có kích thước 0 bytes");
        }
        
        const size = 512;
        const circleMask = Buffer.from(`
            <svg width="${size}" height="${size}">
                <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="white"/>
            </svg>
        `);

        const imageBuffer = await fs.promises.readFile(downloadedImage);
        
        // Kiểm tra định dạng file và xử lý lỗi
        try {
            await sharp(imageBuffer)
                .resize(size, size, {
                    fit: 'cover',
                    position: 'center'
                })
                .composite([{
                    input: circleMask,
                    blend: 'dest-in'
                }])
                .toFile(outputWebp);
        } catch (sharpError) {
            console.log("Sharp không thể xử lý, thử FFmpeg...");
            // Nếu Sharp thất bại, dùng FFmpeg để chuyển đổi
            const tempPng = path.join(tempDir, `temp_${idImage}.png`);
            try {
                await execAsync(`ffmpeg -i "${downloadedImage}" -vf "scale=${size}:${size}:force_original_aspect_ratio=increase,crop=${size}:${size}" "${tempPng}"`);
                const processedBuffer = await fs.promises.readFile(tempPng);
                await sharp(processedBuffer)
                    .webp({ quality: 80 })
                    .toFile(outputWebp);
                await deleteFile(tempPng);
            } catch (ffmpegError) {
                throw new Error(`Không thể xử lý file: ${ffmpegError.message}`);
            }
        }

        const [linkUploadZalo, stickerData] = await Promise.all([
            api.uploadAttachment([outputWebp], message.threadId, message.type),
            getVideoMetadata(outputWebp)
        ]);

        const finalUrl = linkUploadZalo[0].fileUrl || linkUploadZalo[0].normalUrl;

        // Track sticker creation
        trackStickerCreation('image');

        return {
            path: outputWebp,
            url: finalUrl,
            stickerData: stickerData
        };
    } catch (error) {
        console.error("Lỗi khi tạo Webp:", error);
        const object = {
            caption: `❌ Đã xảy ra lỗi khi xử lý hình ảnh!\n\nLỗi: ${error.message}\n\nVui lòng thử với file khác hoặc kiểm tra định dạng file.`,
        };
        await sendMessageWarningRequest(api, message, object, 30000);
        return null;
    } finally {
        await deleteFile(downloadedImage);
        await deleteFile(outputWebp);
    }
}

//Hàm convertToWebp gốc, giờ sẽ kiểm tra định dạng file
export async function convertToWebp(inputPath, outputPath, maxStickerSize = DEFAULT_MAX_STICKER_SIZE) {
    await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });

    const extension = path.extname(inputPath).toLowerCase();

    // Nếu là file GIF, sử dụng hàm chuyên biệt với sharp
    if (extension === '.gif') {
        console.log('🎭 Phát hiện file GIF, đang xử lý bằng Sharp (THONPT SUB)...');
        return convertGifToWebp(inputPath, outputPath, maxStickerSize);
    }

    // Nếu không phải GIF, sử dụng logic FFmpeg cũ cho video và các loại ảnh khác
    console.log(`🖼️ Phát hiện file ${extension}, đang xử lý bằng FFmpeg...`);
    const filterChain = buildWebpFilterChain(maxStickerSize);

    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .outputOptions([
                '-vf', filterChain,
                '-c:v', 'libwebp',
                '-lossless', '0',
                '-compression_level', '6',
                '-q:v', '60',
                '-loop', '0',
                '-preset', 'default',
                '-cpu-used', '4',
                '-deadline', 'realtime',
                '-threads', 'auto',
                '-an',
                '-vsync', '0',
                '-pix_fmt', 'yuva420p'
            ])
            .save(outputPath)
            .on('end', () => {
                resolve(true);
            })
            .on('error', (err) => {
                console.error('Lỗi khi chuyển đổi sang WebP bằng FFmpeg:', err.message);
                reject(err instanceof Error ? err : new Error(String(err)));
            });
    });
}

/**
 * Xử lý WebP bị lỗi bằng cách chuyển đổi sang định dạng khác
 */
export async function fixCorruptedWebp(inputPath, outputPath) {
    try {
        // Thử chuyển đổi WebP bị lỗi sang PNG trước
        const tempPng = inputPath.replace('.webp', '_temp.png');
        
        await execAsync(`ffmpeg -i "${inputPath}" -f image2 "${tempPng}"`);
        
        // Sau đó chuyển PNG sang WebP mới
        await execAsync(`ffmpeg -i "${tempPng}" -c:v libwebp -quality 80 "${outputPath}"`);
        
        // Xóa file tạm
        await deleteFile(tempPng);
        
        return true;
    } catch (error) {
        console.error('Không thể sửa WebP bị lỗi:', error.message);
        return false;
    }
}

/**
 * Tạo WebP animation từ video với xử lý frame tốt hơn
 */
export async function createSmoothWebpAnimation(inputPath, outputPath) {
    try {
        await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
        
        return new Promise((resolve, reject) => {
            ffmpeg(inputPath)
                .inputOptions([
                    '-framerate', '30',
                    '-avoid_negative_ts', 'make_zero',
                    '-fflags', '+genpts'
                ])
                .outputOptions([
                    '-vf', 'scale=512:512:force_original_aspect_ratio=decrease:flags=fast_bilinear,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000',
                    '-c:v', 'libwebp',
                    '-lossless', '0',
                    '-compression_level', '3',
                    '-q:v', '70',
                    '-loop', '0',
                    '-preset', 'default',
                    '-cpu-used', '3',
                    '-deadline', 'good',
                    '-threads', 'auto',
                    '-vsync', '0',
                    '-t', '6',
                    '-pix_fmt', 'yuv420p',
                '-an',
                '-shortest'
                ])
                .save(outputPath)
                .on('end', () => {
                    console.log('✅ Tạo WebP animation thành công');
                    resolve(true);
                })
                .on('error', (err) => {
                    console.error('❌ Lỗi khi tạo WebP animation:', err.message);
                    reject(err instanceof Error ? err : new Error(String(err)));
                });
        });
    } catch (error) {
        console.error('Lỗi trong createSmoothWebpAnimation:', error);
        throw error;
    }
}

/**
 * Xử lý đặc biệt cho GIF và video nhỏ để tránh ghosting
 */
export async function createCleanWebpAnimation(inputPath, outputPath) {
    try {
        await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
        
        return new Promise((resolve, reject) => {
            ffmpeg(inputPath)
                .inputOptions([
                    '-avoid_negative_ts', 'make_zero',
                    '-fflags', '+genpts'
                ])
                .outputOptions([
                    '-vf', 'scale=512:512:force_original_aspect_ratio=decrease:flags=fast_bilinear,format=yuv420p',
                    '-c:v', 'libwebp',
                    '-lossless', '0',
                    '-compression_level', '2',
                    '-q:v', '80',
                    '-loop', '0',
                    '-preset', 'default',
                    '-cpu-used', '2',
                    '-deadline', 'best',
                    '-threads', 'auto',
                    '-vsync', '0',
                    '-t', '5',
                    '-pix_fmt', 'yuv420p',
                '-an',
                '-shortest'
                ])
                .save(outputPath)
                .on('end', () => {
                    console.log('✅ Tạo WebP animation sạch thành công');
                    resolve(true);
                })
                .on('error', (err) => {
                    console.error('❌ Lỗi khi tạo WebP animation sạch:', err.message);
                    reject(err instanceof Error ? err : new Error(String(err)));
                });
        });
    } catch (error) {
        console.error('Lỗi trong createCleanWebpAnimation:', error);
        throw error;
    }
}

// Hàm chuyên dụng để chuyển đổi GIF sang WebP bằng sharp
export async function convertGifToWebp(inputPath, outputPath, maxSize = DEFAULT_MAX_STICKER_SIZE) {
    const safeSize = normalizeMaxSize(maxSize);
    try {
        console.log('🎭 Xử lý GIF bằng Sharp (THONPT SUB enhanced)...');
        await sharp(inputPath, { animated: true }) // Đọc tất cả các frame của GIF
            .resize({
                width: safeSize,
                height: safeSize,
                fit: 'inside', // Giữ tỷ lệ, đảm bảo không vượt quá maxSize
                withoutEnlargement: true // Không phóng to ảnh nhỏ hơn maxSize
            })
            .webp({
                quality: 80, // Chất lượng khá tốt
                effort: 4    // Cân bằng giữa tốc độ và dung lượng file
            })
            .toFile(outputPath);
        console.log('✅ Sharp xử lý GIF thành công');
        return true;
    } catch (error) {
        console.error('❌ Lỗi khi chuyển đổi GIF sang WebP bằng Sharp:', error);
        throw error; // Ném lỗi để hàm gọi có thể xử lý
    }
}
