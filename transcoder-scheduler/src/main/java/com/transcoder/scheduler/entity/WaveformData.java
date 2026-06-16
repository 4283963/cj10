package com.transcoder.scheduler.entity;

import java.util.List;

public class WaveformData {

    private String taskId;

    private Double duration;

    private Integer sampleRate;

    private Integer channels;

    private List<String> channelNames;

    private List<List<Float>> waveform;

    private String filePath;

    public String getTaskId() {
        return taskId;
    }

    public void setTaskId(String taskId) {
        this.taskId = taskId;
    }

    public Double getDuration() {
        return duration;
    }

    public void setDuration(Double duration) {
        this.duration = duration;
    }

    public Integer getSampleRate() {
        return sampleRate;
    }

    public void setSampleRate(Integer sampleRate) {
        this.sampleRate = sampleRate;
    }

    public Integer getChannels() {
        return channels;
    }

    public void setChannels(Integer channels) {
        this.channels = channels;
    }

    public List<String> getChannelNames() {
        return channelNames;
    }

    public void setChannelNames(List<String> channelNames) {
        this.channelNames = channelNames;
    }

    public List<List<Float>> getWaveform() {
        return waveform;
    }

    public void setWaveform(List<List<Float>> waveform) {
        this.waveform = waveform;
    }

    public String getFilePath() {
        return filePath;
    }

    public void setFilePath(String filePath) {
        this.filePath = filePath;
    }
}
