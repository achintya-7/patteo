class Patteo < Formula
  desc "Fast, keyboard-first terminal client for Paseo"
  homepage "https://github.com/achintya-7/patteo"
  version "0.7.0"
  license "Apache-2.0"

  on_macos do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.7.0/patteo-darwin-arm64.tar.gz"
      sha256 "7fb6bb25ddb1037ab60635efe046fef05977bb469290290a2933b4722109397e"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.7.0/patteo-darwin-x64.tar.gz"
      sha256 "ff4a8b64ccc8f79288d45b694e0d2bb6bdaf1df6fae33c1589441c177644dc4c"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/achintya-7/patteo/releases/download/v0.7.0/patteo-linux-arm64.tar.gz"
      sha256 "ccddaab425408f4ad443913a4454b8d8b69f553adc273ec76d4f799d773df349"
    end
    on_intel do
      url "https://github.com/achintya-7/patteo/releases/download/v0.7.0/patteo-linux-x64.tar.gz"
      sha256 "9ce696ba1b0cfc5d8df378831e55568411fccb8c69f6e7c4ed01eb6f744d73e6"
    end
  end

  def install
    bin.install "patteo"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/patteo --version")
  end
end
