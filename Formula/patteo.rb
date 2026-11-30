class Patteo < Formula
  desc "Fast, keyboard-first terminal client for Paseo"
  homepage "https://github.com/achintya-7/patteo"
  version "0.2.0"
  license "Apache-2.0"

  on_macos do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.2.0/patteo-darwin-arm64.tar.gz"
      sha256 "5b064ebee762b1cb3536b221b2faf5f0bdb7e98e666caf03b282bbbf2a48ddcc"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.2.0/patteo-darwin-x64.tar.gz"
      sha256 "3cab4f034c16f49ebc85fa6f71bc25c4dd97c7cff9b43f88789f233d0cc6873f"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.2.0/patteo-linux-arm64.tar.gz"
      sha256 "c02e63ec204008281061deb16e4eacc9a34f560cb6dec690462b3172c03be453"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.2.0/patteo-linux-x64.tar.gz"
      sha256 "efeec071198afb28a12e2c4a4154a62b4f8058c3f22c555ed8fa3b35c8208279"
    end
  end

  def install
    bin.install "patteo"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/patteo --version")
  end
end
