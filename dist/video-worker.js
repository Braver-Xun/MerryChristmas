/* One worker per export. The codec's WebAssembly and virtual filesystem are
   released when the worker is terminated, even if the user cancels midway. */
'use strict';

let encoder;
let codec;
self.onmessage = async ({data}) => {
  try {
    if (data.type === 'start') {
      if (typeof H264MP4Module === 'undefined') importScripts('video-codec.js');
      // This Emscripten release exposes a thenable module. Resolve without
      // passing it through another Promise, which would re-assimilate it.
      await new Promise((resolve, reject) => {
        codec = H264MP4Module({onAbort:reject});
        codec.then(() => resolve());
      });
      encoder = new codec.H264MP4Encoder();
      encoder.width = data.width;
      encoder.height = data.height;
      encoder.frameRate = data.frameRate;
      encoder.speed = 5;
      encoder.quantizationParameter = 20;
      encoder.groupOfPictures = data.frameRate;
      encoder.initialize();
    } else if (data.type === 'frame') {
      encoder.addFrameRgba(new Uint8Array(data.buffer));
    } else if (data.type === 'finish') {
      encoder.finalize();
      const bytes = codec.FS.readFile(encoder.outputFilename);
      encoder.delete();
      encoder = null;
      self.postMessage({type:'done', buffer:bytes.buffer}, [bytes.buffer]);
      return;
    }
    self.postMessage({type:'ready'});
  } catch {
    self.postMessage({type:'error', message:'视频编码失败，请在手机浏览器里重新打开贺卡试试。'});
  }
};
