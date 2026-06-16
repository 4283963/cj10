package com.transcoder.scheduler.controller;

import com.transcoder.scheduler.common.Result;
import com.transcoder.scheduler.entity.WaveformData;
import com.transcoder.scheduler.service.WaveformService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.InputStream;

@RestController
@RequestMapping("/api")
public class WaveformController {

    private final WaveformService waveformService;

    public WaveformController(WaveformService waveformService) {
        this.waveformService = waveformService;
    }

    @GetMapping("/waveform/{taskId}")
    public Result<WaveformData> getWaveformData(@PathVariable String taskId) {
        WaveformData waveformData = waveformService.getWaveformData(taskId);
        return Result.success(waveformData);
    }

    @GetMapping("/preview/slice")
    public ResponseEntity<byte[]> getSlicePreview(
            @RequestParam String taskId,
            @RequestParam double startTime,
            @RequestParam double duration) {
        
        InputStream inputStream = waveformService.requestSlicePreview(taskId, startTime, duration);
        
        try {
            byte[] videoBytes = inputStream.readAllBytes();
            
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.parseMediaType("video/mp4"));
            headers.setContentLength(videoBytes.length);
            headers.setCacheControl("no-cache, no-store, must-revalidate");
            headers.setPragma("no-cache");
            headers.setExpires(0);
            
            return ResponseEntity.ok()
                    .headers(headers)
                    .body(videoBytes);
        } catch (Exception e) {
            throw new RuntimeException("读取视频流失败", e);
        }
    }
}
