class Patteo < Formula
  desc "Fast, keyboard-first terminal client for Paseo"
  homepage "https://github.com/achintya-7/patteo"
  version "0.9.0"
  license "Apache-2.0"

  on_macos do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.9.0/patteo-darwin-arm64.tar.gz"
      sha256 "5f6a80020229cc70c077ae4b4e815031908d897dcf04521a5a6021d1ff1a2335"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.9.0/patteo-darwin-x64.tar.gz"
      sha256 "c8ca4c8d45a864f81d0b0047f178b8e0b3f2e2fe7fa5706cbe85d80fdd9e3c47"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.9.0/patteo-linux-arm64.tar.gz"
      sha256 "56081ab65412227dcaf361e1bac9699b37130f9c74633afce4a8374ce0b350b0"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.9.0/patteo-linux-x64.tar.gz"
      sha256 "f3d852291c31a38019f80c51337eb644911078426bace0c3046df38161f7954d"
    end
  end

  def install
    bin.install "patteo"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/patteo --version")
  end
end
