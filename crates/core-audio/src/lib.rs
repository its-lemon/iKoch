//! Multi-stream WASAPI audio capture (Game Loopback + Microphone + Optional Secondary Output),
//! pure-Rust RNNoise mic denoising (`nnnoiseless`), synchronized Mixdown + clean stem tracks,
//! `48 kHz` Stereo resampling (`rubato`), QPC clock alignment, and Media Foundation AAC encoding.

#[cfg(windows)]
pub mod aac_encoder;
#[cfg(windows)]
pub mod capture;
pub mod denoise;
#[cfg(windows)]
pub mod devices;
#[cfg(windows)]
pub mod mf_verify;
#[cfg(windows)]
pub mod process_loopback;
pub mod resampler;

#[cfg(target_os = "linux")]
pub mod linux;

#[cfg(windows)]
pub use aac_encoder::{elapsed_48k_frames, sample_index_to_pts_us, MfAacEncoder};
#[cfg(windows)]
pub use capture::{
    is_ptt_key_down, start_audio_pipeline, target_aac_bitrate_kbps, AudioControlCommand,
    AudioOutputEvent, AudioPipelineHandle, AudioPipelineTelemetry, AudioTrackTelemetry,
};
pub use core_types::{
    ActiveAudioAppInfo, AppAudioSlotConfig, AudioDeviceInfo, AudioError, AudioOutputMode,
    AudioSettings, AudioStreamHeader, MediaPacket, MicActivationMode, MicDeviceConfig, TrackKind,
};
pub use denoise::{
    mix_stereo_blocks_soft_clip, soft_clip_sample, MicNoiseProcessor, RNNOISE_FRAME_SIZE,
};
#[cfg(windows)]
pub use devices::{
    enumerate_capture_devices, enumerate_render_devices, enumerate_render_devices_with_activity,
};
#[cfg(windows)]
pub use mf_verify::{verify_mp4_audio_with_mf_source_reader, MfAudioVerifyReport};
#[cfg(windows)]
pub use process_loopback::{
    enumerate_audio_sessions, find_best_pid_for_processes, is_pid_running, list_active_audio_apps,
    AudioSessionInfo, ProcessLoopbackStream,
};
pub use resampler::{
    float_frame_to_i16, linear_to_dbfs, Stereo48kResampler, AAC_FRAME_SAMPLES, TARGET_CHANNELS,
    TARGET_SAMPLE_RATE_HZ,
};

#[cfg(target_os = "linux")]
pub use linux::{
    elapsed_48k_frames, enumerate_capture_devices, enumerate_render_devices,
    enumerate_render_devices_with_activity, is_ptt_key_down, list_active_audio_apps,
    sample_index_to_pts_us, start_audio_pipeline, target_aac_bitrate_kbps,
    verify_mp4_audio_with_mf_source_reader, AudioControlCommand, AudioOutputEvent,
    AudioPipelineHandle, AudioPipelineTelemetry, AudioTrackTelemetry, MfAacEncoder,
    MfAudioVerifyReport,
};
