"""Kairo Oracle worker helpers: local Kokoro TTS + faster-whisper captions.

Both run fully on-box (no paid API, no audio leaves the VM). Model weights
download once into the cache volume on first use.
"""
