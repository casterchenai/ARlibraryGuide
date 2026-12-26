const SCENE_LIMITS={seconds:300,localVideoBytes:96*1024*1024,frames:12};
/** Browser-only, bounded, silent visual sampling. Original files never leave the device. */
function wait(target, event, signal) {
    return new Promise((resolve, reject) => {
        const done = () => { cleanup(); resolve(); }, failed = () => { cleanup(); reject(Error('无法解码视频，请使用MP4/H.264或改拍照片')); };
        const cleanup = () => { clearTimeout(timer); target.removeEventListener(event, done); target.removeEventListener('error', failed); signal.removeEventListener('abort', failed); };
        const timer = setTimeout(failed, 12000);
        target.addEventListener(event, done, { once: true });
        target.addEventListener('error', failed, { once: true });
        signal.addEventListener('abort', failed, { once: true });
        if (signal.aborted)
            failed();
    });
}
function jpeg(source, width, height, turn=0) {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1 || width * height > 40000000)
        throw Error('画面尺寸无效或过大');
    const scale = Math.min(1, 1600 / Math.max(width, height)), canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((turn?height:width) * scale));
    canvas.height = Math.max(1, Math.round((turn?width:height) * scale));
    const context = canvas.getContext('2d');
    if (!context)
        throw Error('此设备无法生成画面');
    context.translate(canvas.width/2,canvas.height/2);
    context.rotate(turn*Math.PI/2);
    const w=turn?canvas.height:canvas.width,h=turn?canvas.width:canvas.height;
    context.drawImage(source,-w/2,-h/2,w,h);
    for (const quality of [0.8, 0.65, 0.45]) {
        const data = canvas.toDataURL('image/jpeg', quality);
        if (data.length <= 460000)
            return data;
    }
    throw Error('画面过大，请对准少量书本近拍');
}
async function sampleSceneFile(file, signal, recordedDuration, turn=0) {
    if (file.size < 1 || file.size > SCENE_LIMITS.localVideoBytes)
        throw Error('所选文件须小于96MB；视频请分段拍摄');
    const photo = /^image\/(jpeg|png|webp)$/.test(file.type);
    if (!photo && !['video/mp4', 'video/webm', 'video/quicktime', 'video/3gpp'].includes(file.type))
        throw Error('请选择MP4/WebM视频或JPEG/PNG/WebP照片');
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())), b => b.toString(16).padStart(2, '0')).join('');
    if (signal.aborted)
        throw Error('已取消');
    const url = URL.createObjectURL(file);
    try {
        if (photo) {
            const image = new Image();
            image.src = url;
            await image.decode();
            if (signal.aborted)
                throw Error('已取消');
            return { kind: 'photo', duration: 0, sourceSha256: hash, frames: [{ at: 0, jpeg: jpeg(image, image.naturalWidth, image.naturalHeight) }] };
        }
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        try {
            const loaded = wait(video, 'loadeddata', signal);
            video.src = url;
            video.load();
            await loaded;
            let duration = video.duration;
            if (!Number.isFinite(duration) && recordedDuration)
                duration = recordedDuration;
            if (!Number.isFinite(duration)) {
                const end = wait(video, 'timeupdate', signal);
                video.currentTime = 1e8;
                await end;
                duration = video.duration;
            }
            if (!(duration > 0 && duration <= SCENE_LIMITS.seconds + 0.5))
                throw Error('视频应为5分钟以内；请分段拍摄，或改拍书名近照');
            duration = Math.min(duration, SCENE_LIMITS.seconds);
            const count = Math.min(SCENE_LIMITS.frames, Math.max(2, Math.ceil(duration * 2))), frames = [];
            for (let i = 0; i < count; i++) {
                if (signal.aborted)
                    throw Error('已取消');
                const at = (i + 0.5) * duration / count;
                if (Math.abs(video.currentTime - at) > 0.00001) {
                    const seek = wait(video, 'seeked', signal);
                    video.currentTime = at;
                    await seek;
                }
                frames.push({ at, jpeg: jpeg(video, video.videoWidth, video.videoHeight, turn) });
            }
            return { kind: 'video-sampled', duration, sourceSha256: hash, frames };
        }
        finally {
            video.pause();
            video.removeAttribute('src');
            video.load();
        }
    }
    finally {
        URL.revokeObjectURL(url);
    }
}
