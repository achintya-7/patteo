class Patteo < Formula
  desc "Fast, keyboard-first terminal client for Paseo"
  homepage "https://github.com/achintya-7/patteo"
  version "0.10.0"
  license "Apache-2.0"

  on_macos do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.10.0/patteo-darwin-arm64.tar.gz"
      sha256 "329b03eb5ccbeee0c161f29b41dcedc9138ab7fdd16100b23d4131f0e6f80de5"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.10.0/patteo-darwin-x64.tar.gz"
      sha256 "02dab157d452691887d2f520c93ed75dbe347c808d31c643d0c02ab7ffc44e53"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.10.0/patteo-linux-arm64.tar.gz"
      sha256 "b666f651d337c7e52a55edbf9f3ad2722262eedb5f0d58b8bcdd9b5495999f55"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.10.0/patteo-linux-x64.tar.gz"
      sha256 "a64e71079b9e7d69055579097341a97f6151410a8a3a0f2656f283adc12aa744"
    end
  end

  def install
    bin.install "patteo"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/patteo --version")
  end
end
